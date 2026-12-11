import { Prisma, type StatusNota } from "@prisma/client";
import { prisma } from "./prisma";
import { consultarFaturamento, faturarNoProtheus, type RespostaFaturamento } from "./integrations/protheus";
import { IntegrationError } from "./integrations/http";
import { consultarCobrancaPix, criarCobrancaPix } from "./integrations/pix";
import { criarLinkCartao } from "./integrations/saude-service";
import { criarLinkRede } from "./integrations/rede";
import { lerOperadora, OPERADORA_LABEL, operadoraManual } from "./operadoras";
import { isValidCnpj, isValidCpf } from "./validators";

export const FORMA_COBRANCA_LABEL: Record<string, string> = {
  PROTHEUS: "Condicao do Protheus (a vista / boleto)",
  PIX: "Pix (Caixa)",
  CARTAO: "Cartao (Rede ou Saude Service)",
};

type CobrancaNota = { formaCobranca: string; emitirQuando: string; pagoEm: Date | null };

/** Pix/cartao com "emitir depois do pagamento" so libera a NF quando o pagamento for confirmado. */
export function aguardandoPagamento(n: CobrancaNota) {
  return (n.formaCobranca === "PIX" || n.formaCobranca === "CARTAO") && n.emitirQuando === "PAGAMENTO" && !n.pagoEm;
}

type CadastroNota = {
  tipoPessoa: string; documento: string; cep: string; logradouro: string; numero: string;
  bairro: string; cidade: string; uf: string; codigoMunicipio: string;
};

/** O que falta no cadastro para emitir ou cobrar. Pedidos do CRM podem chegar incompletos. */
export function pendenciasCadastro(n: CadastroNota, itens?: { produto: string; valorUnitario?: number | { toNumber(): number } }[]) {
  const f: string[] = [];
  if (!(n.tipoPessoa === "J" ? isValidCnpj(n.documento) : isValidCpf(n.documento))) f.push(n.tipoPessoa === "J" ? "CNPJ valido" : "CPF valido");
  if (n.cep.length !== 8) f.push("CEP");
  if (!n.logradouro.trim()) f.push("logradouro");
  if (!n.numero.trim()) f.push("numero");
  if (!n.bairro.trim()) f.push("bairro");
  if (!n.cidade.trim() || n.uf.length !== 2) f.push("cidade/UF");
  if (n.codigoMunicipio.length !== 7) f.push("codigo IBGE do municipio");
  if (itens?.some((i) => !i.produto.trim() || i.produto === PRODUTO_A_DEFINIR)) f.push("codigo do produto nos itens");
  if (itens?.some((i) => i.valorUnitario !== undefined && Number(i.valorUnitario) <= 0)) f.push("valor dos itens");
  return f;
}

export const PRODUTO_A_DEFINIR = "A-DEFINIR";

export function temCobranca(n: { linkPagamento: string | null; pixCopiaECola: string | null }) {
  return Boolean(n.linkPagamento || n.pixCopiaECola);
}

/** Operacoes oferecidas no formulario. Configuravel: NF_OPERACOES="VENDA=Venda de mercadoria;SERVICO=Servico" */
export function operacoes(): { codigo: string; nome: string }[] {
  const raw = process.env.NF_OPERACOES?.trim() || "VENDA=Venda de produto;DIRECTPAY=Tratamento (Direct Pay);BONIFICACAO=Bonificacao";
  return raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [codigo, ...nome] = p.split("=");
      return { codigo: codigo.trim(), nome: (nome.join("=") || codigo).trim() };
    });
}

export const STATUS_NOTA_LABEL: Record<StatusNota, string> = {
  RASCUNHO: "Rascunho",
  FATURANDO: "Emitindo",
  FATURADO: "Emitida",
  ERRO_FATURAMENTO: "Erro na emissao",
  CANCELADO: "Cancelada",
};

export const STATUS_NOTA_TONE: Record<StatusNota, string> = {
  RASCUNHO: "neutral",
  FATURANDO: "info",
  FATURADO: "done",
  ERRO_FATURAMENTO: "danger",
  CANCELADO: "muted",
};

export function podeEditarNota(status: StatusNota) {
  return status === "RASCUNHO" || status === "ERRO_FATURAMENTO";
}

export async function eventoNota(notaId: string, tipo: string, mensagem: string, userId?: string | null, dados?: unknown) {
  await prisma.eventoNota.create({
    data: {
      notaId,
      tipo,
      mensagem,
      userId: userId ?? null,
      dados: dados === undefined ? undefined : (JSON.parse(JSON.stringify(dados)) as Prisma.InputJsonValue),
    },
  });
}

async function aplicarResposta(notaId: string, r: RespostaFaturamento, userId: string | null) {
  const comum = {
    protheusCliente: r.cliente ?? undefined,
    protheusLoja: r.loja ?? undefined,
    protheusPedido: r.pedido ?? undefined,
    nfNumero: r.notaFiscal?.numero ?? undefined,
    nfSerie: r.notaFiscal?.serie ?? undefined,
    nfChave: r.notaFiscal?.chave ?? undefined,
    nfStatus: r.status,
    nfMensagem: r.mensagem ?? null,
    ...(r.boletos ? { boletos: JSON.parse(JSON.stringify(r.boletos)) as Prisma.InputJsonValue } : {}),
  };
  if (r.status === "AUTORIZADA") {
    await prisma.notaAvulsa.updateMany({ where: { id: notaId, status: "FATURANDO" }, data: { ...comum, status: "FATURADO", faturadoEm: new Date() } });
    await eventoNota(notaId, "NF_AUTORIZADA", `NF-e ${r.notaFiscal?.numero ?? ""} autorizada.`, userId, r);
  } else if (r.status === "PROCESSANDO") {
    await prisma.notaAvulsa.update({ where: { id: notaId }, data: comum });
    await eventoNota(notaId, "NF_PROCESSANDO", "Protheus recebeu; NF-e em transmissao.", userId, r);
  } else {
    await prisma.notaAvulsa.updateMany({ where: { id: notaId, status: "FATURANDO" }, data: { ...comum, status: "ERRO_FATURAMENTO" } });
    await eventoNota(notaId, "NF_ERRO", `Protheus devolveu ${r.status}: ${r.mensagem ?? "sem mensagem"}`, userId, r);
  }
}

export async function emitirNota(notaId: string, userId: string | null) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId }, include: { itens: { orderBy: { ordem: "asc" } } } });
  if (!nota) throw new Error("Nota nao encontrada.");
  if (!podeEditarNota(nota.status)) throw new Error("Esta nota nao pode ser emitida neste status.");
  if (nota.itens.length === 0) throw new Error("Inclua pelo menos um item.");
  if (aguardandoPagamento(nota)) throw new Error("Esta nota so e emitida depois que o pagamento for confirmado.");
  const faltaEmitir = pendenciasCadastro(nota, nota.itens);
  if (faltaEmitir.length) throw new Error(`Complete o cadastro antes de emitir: ${faltaEmitir.join(", ")}.`);

  const trava = await prisma.notaAvulsa.updateMany({ where: { id: nota.id, status: nota.status }, data: { status: "FATURANDO" } });
  if (trava.count === 0) throw new Error("A nota foi alterada por outra pessoa. Atualize a pagina.");
  await eventoNota(nota.id, "EMISSAO_INICIADA", "Envio ao Protheus iniciado.", userId);

  try {
    const r = await faturarNoProtheus({
      idExterno: nota.id,
      origem: "AVULSA",
      operacao: nota.operacao,
      cliente: {
        tipoPessoa: nota.tipoPessoa,
        documento: nota.documento,
        nome: nota.nome,
        inscricaoEstadual: nota.inscricaoEstadual,
        email: nota.email,
        telefone: nota.telefone,
        cep: nota.cep,
        logradouro: nota.logradouro,
        numero: nota.numero,
        complemento: nota.complemento,
        bairro: nota.bairro,
        cidade: nota.cidade,
        uf: nota.uf,
        codigoMunicipio: nota.codigoMunicipio,
      },
      itens: nota.itens.map((i) => ({
        produto: i.produto,
        descricao: i.descricao,
        quantidade: Number(i.quantidade),
        valorUnitario: Number(i.valorUnitario),
      })),
      condicaoPagamento:
        nota.formaCobranca === "PIX"
          ? process.env.PROTHEUS_CONDICAO_PIX || nota.condicaoPagamento
          : nota.formaCobranca === "CARTAO"
            ? process.env.PROTHEUS_CONDICAO_CARTAO || nota.condicaoPagamento
            : nota.condicaoPagamento,
      observacao: nota.observacoes,
      ...(nota.formaCobranca !== "PROTHEUS"
        ? { pagamento: { forma: nota.formaCobranca as "PIX" | "CARTAO", parcelas: nota.parcelasMax, idTransacao: nota.pagamentoIdExterno, data: nota.pagoEm } }
        : {}),
    });
    await aplicarResposta(nota.id, r, userId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await prisma.notaAvulsa.updateMany({ where: { id: nota.id, status: "FATURANDO" }, data: { status: "ERRO_FATURAMENTO", nfMensagem: msg } });
    await eventoNota(nota.id, "NF_ERRO", msg, userId, error instanceof IntegrationError ? error.detalhe : undefined);
    throw new Error(`Falha ao emitir: ${msg}`);
  }
}

export async function atualizarNota(notaId: string, userId: string) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId } });
  if (!nota || nota.status !== "FATURANDO") throw new Error("So da para consultar notas em emissao.");
  await aplicarResposta(nota.id, await consultarFaturamento(nota.id), userId);
}

export async function cancelarNota(notaId: string, userId: string, motivo: string) {
  const r = await prisma.notaAvulsa.updateMany({
    where: { id: notaId, status: { in: ["RASCUNHO", "ERRO_FATURAMENTO"] } },
    data: { status: "CANCELADO" },
  });
  if (r.count === 0) throw new Error("So rascunhos ou notas com erro podem ser cancelados aqui. NF-e autorizada se cancela no Protheus.");
  await eventoNota(notaId, "CANCELADA", `Cancelada: ${motivo || "sem motivo"}`, userId);
}

/** Condicoes de pagamento do Protheus oferecidas no formulario. NF_CONDICOES="001=A vista;BOL30=Boleto 30 dias" */
export function condicoes(): { codigo: string; nome: string }[] {
  const raw = process.env.NF_CONDICOES?.trim() || "001=A vista;BOL30=Boleto 30 dias;BOL3X=Boleto 30/60/90";
  return raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [codigo, ...nome] = p.split("=");
      return { codigo: codigo.trim(), nome: (nome.join("=") || codigo).trim() };
    });
}

/** Gera a cobranca Pix ou o link de cartao de uma nota (antes ou depois da emissao). */
export async function gerarCobrancaNota(notaId: string, userId: string, linkManual?: string, operadoraEscolhida?: string) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId } });
  if (!nota) throw new Error("Nota nao encontrada.");
  if (nota.formaCobranca !== "PIX" && nota.formaCobranca !== "CARTAO") throw new Error("Esta nota e cobrada pela condicao do Protheus.");
  if (nota.status === "CANCELADO") throw new Error("Nota cancelada.");
  if (nota.pagoEm) throw new Error("Esta nota ja foi paga.");
  if (temCobranca(nota)) throw new Error("A cobranca desta nota ja foi gerada.");
  const faltaCobrar = pendenciasCadastro(nota, await prisma.itemNota.findMany({ where: { notaId: nota.id } }));
  if (faltaCobrar.length) throw new Error(`Complete o cadastro antes de gerar a cobranca: ${faltaCobrar.join(", ")}.`);
  const valor = Number(nota.valorTotal);
  const ref = `NF${nota.numeroInterno}`;

  let data: Prisma.NotaAvulsaUpdateManyMutationInput;
  if (nota.formaCobranca === "PIX") {
    const cob = await criarCobrancaPix({ vendaId: nota.id, pacienteNome: nota.nome, pacienteCpf: nota.tipoPessoa === "F" ? nota.documento : null, valor, numeroCaixa: ref });
    data = { pagamentoIdExterno: cob.txid, pixCopiaECola: cob.copiaECola, pagamentoExpiraEm: cob.expiraEm };
  } else {
    const operadora = lerOperadora(operadoraEscolhida || nota.operadoraCartao, nota.parcelasMax);
    if (operadoraManual(operadora)) {
      const url = (linkManual ?? "").trim();
      if (!/^https?:\/\/\S+$/i.test(url)) throw new Error(`Cole o link de pagamento criado no portal da ${OPERADORA_LABEL[operadora]}.`);
      data = { linkPagamento: url, operadoraCartao: operadora };
    } else {
      const link =
        operadora === "REDE"
          ? await criarLinkRede({ referencia: ref, valor, parcelasMax: nota.parcelasMax })
          : await criarLinkCartao({ vendaId: nota.id, pacienteNome: nota.nome, pacienteCpf: nota.tipoPessoa === "F" ? nota.documento : null, pacienteEmail: nota.email, valor, parcelasMax: nota.parcelasMax, numeroCaixa: ref });
      data = { linkPagamento: link.url, pagamentoIdExterno: link.idExterno, pagamentoExpiraEm: link.expiraEm ?? null, operadoraCartao: operadora };
    }
  }
  const r = await prisma.notaAvulsa.updateMany({
    where: { id: nota.id, linkPagamento: null, pixCopiaECola: null, pagoEm: null },
    data: { ...data, cobrancaGeradaEm: new Date() },
  });
  if (r.count === 0) throw new Error("A nota foi alterada por outra pessoa. Atualize a pagina.");
  await eventoNota(nota.id, "COBRANCA_GERADA", nota.formaCobranca === "PIX" ? "Cobranca Pix criada." : "Link de cartao registrado.", userId);
}

/** Confirma o pagamento da nota (webhook, consulta ao banco ou manual). Se a NF esperava o pagamento, emite. */
export async function confirmarPagamentoNota(
  notaId: string,
  info: { valorPago?: number; pagoEm?: Date; origem: string; userId?: string | null; dados?: unknown },
) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId } });
  if (!nota || nota.pagoEm) return;
  const r = await prisma.notaAvulsa.updateMany({
    where: { id: nota.id, pagoEm: null },
    data: { pagoEm: info.pagoEm ?? new Date(), valorPago: info.valorPago ?? Number(nota.valorTotal) },
  });
  if (r.count === 0) return;
  await eventoNota(nota.id, "PAGAMENTO_CONFIRMADO", `Pagamento confirmado (${info.origem}).`, info.userId ?? null, info.dados);
  if (nota.emitirQuando === "PAGAMENTO" && podeEditarNota(nota.status)) {
    try {
      await emitirNota(nota.id, info.userId ?? null);
    } catch (error) {
      console.error("Falha na emissao automatica da nota", error);
    }
  }
}

export async function verificarPixNota(notaId: string, userId: string) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId } });
  if (!nota || nota.formaCobranca !== "PIX" || !nota.pagamentoIdExterno) throw new Error("Esta nota nao tem cobranca Pix.");
  const r = await consultarCobrancaPix(nota.pagamentoIdExterno);
  if (!r.pago) {
    await eventoNota(nota.id, "PIX_CONSULTADO", "Pix ainda nao foi pago.", userId);
    return false;
  }
  await confirmarPagamentoNota(nota.id, { valorPago: r.valorPago, pagoEm: r.pagoEm, origem: "consulta ao banco", userId, dados: r.bruto });
  return true;
}
