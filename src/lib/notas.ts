import { Prisma, type StatusNota } from "@prisma/client";
import { prisma } from "./prisma";
import { consultarFaturamento, faturarNoProtheus, type RespostaFaturamento } from "./integrations/protheus";
import { IntegrationError } from "./integrations/http";

/** Operacoes oferecidas no formulario. Configuravel: NF_OPERACOES="VENDA=Venda de mercadoria;SERVICO=Servico" */
export function operacoes(): { codigo: string; nome: string }[] {
  const raw = process.env.NF_OPERACOES ?? "VENDA=Venda de produto;DIRECTPAY=Tratamento (Direct Pay);BONIFICACAO=Bonificacao";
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

export async function emitirNota(notaId: string, userId: string) {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId }, include: { itens: { orderBy: { ordem: "asc" } } } });
  if (!nota) throw new Error("Nota nao encontrada.");
  if (!podeEditarNota(nota.status)) throw new Error("Esta nota nao pode ser emitida neste status.");
  if (nota.itens.length === 0) throw new Error("Inclua pelo menos um item.");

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
      condicaoPagamento: nota.condicaoPagamento,
      observacao: nota.observacoes,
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
  const raw = process.env.NF_CONDICOES ?? "001=A vista;BOL30=Boleto 30 dias;BOL3X=Boleto 30/60/90";
  return raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [codigo, ...nome] = p.split("=");
      return { codigo: codigo.trim(), nome: (nome.join("=") || codigo).trim() };
    });
}
