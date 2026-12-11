import { Prisma, type StatusVenda, type Venda } from "@prisma/client";
import { prisma } from "./prisma";
import { podeIr } from "./status";
import { pendenciasNf } from "./validators";
import { criarCobrancaPix, consultarCobrancaPix } from "./integrations/pix";
import { criarLinkCartao } from "./integrations/saude-service";
import { criarLinkRede } from "./integrations/rede";
import { lerOperadora, OPERADORA_LABEL, operadoraManual } from "./operadoras";
import { consultarFaturamento, faturarNoProtheus, type RespostaFaturamento } from "./integrations/protheus";
import { IntegrationError } from "./integrations/http";

export async function registrarEvento(
  vendaId: string,
  tipo: string,
  mensagem: string,
  userId?: string | null,
  dados?: unknown,
) {
  await prisma.eventoVenda.create({
    data: {
      vendaId,
      tipo,
      mensagem,
      userId: userId ?? null,
      dados: dados === undefined ? undefined : (JSON.parse(JSON.stringify(dados)) as Prisma.InputJsonValue),
    },
  });
}

/**
 * Muda o status so se a venda ainda estiver num estado de origem valido.
 * Evita corrida (ex.: webhook duplicado, dois cliques em "Faturar").
 */
async function transicionar(venda: Venda, para: StatusVenda, data: Prisma.VendaUpdateManyMutationInput = {}) {
  if (!podeIr(venda.status, para)) {
    throw new Error(`Nao e possivel ir de ${venda.status} para ${para}.`);
  }
  const r = await prisma.venda.updateMany({ where: { id: venda.id, status: venda.status }, data: { ...data, status: para } });
  if (r.count === 0) throw new Error("A venda foi alterada por outra pessoa. Atualize a pagina.");
}

async function carregar(vendaId: string) {
  const venda = await prisma.venda.findUnique({ where: { id: vendaId } });
  if (!venda) throw new Error("Venda nao encontrada.");
  return venda;
}

export async function gerarLinkPagamento(vendaId: string, userId: string, linkManual?: string, operadoraEscolhida?: string) {
  const venda = await carregar(vendaId);
  const valor = Number(venda.valor);

  if (venda.formaPagamento === "PIX") {
    const cob = await criarCobrancaPix({
      vendaId: venda.id,
      pacienteNome: venda.pacienteNome,
      pacienteCpf: venda.pacienteCpf,
      valor,
      numeroCaixa: venda.numeroCaixa,
    });
    await transicionar(venda, "LINK_GERADO", {
      pagamentoIdExterno: cob.txid,
      pixCopiaECola: cob.copiaECola,
      linkPagamento: null,
      pagamentoExpiraEm: cob.expiraEm,
    });
    await registrarEvento(venda.id, "PIX_GERADO", `Cobranca Pix criada (txid ${cob.txid}).`, userId);
    return;
  }

  const operadora = lerOperadora(operadoraEscolhida, venda.parcelasMax);
  const nomeOp = OPERADORA_LABEL[operadora];
  if (operadoraManual(operadora)) {
    const url = (linkManual ?? "").trim();
    if (!/^https?:\/\/\S+$/i.test(url)) throw new Error(`Cole o link de pagamento criado no portal da ${nomeOp}.`);
    await transicionar(venda, "LINK_GERADO", { linkPagamento: url, pagamentoIdExterno: null, operadoraCartao: operadora });
    await registrarEvento(venda.id, "LINK_MANUAL", `Link da ${nomeOp} registrado manualmente.`, userId, { url });
    return;
  }

  const link =
    operadora === "REDE"
      ? await criarLinkRede({ referencia: venda.numeroCaixa, valor, parcelasMax: venda.parcelasMax })
      : await criarLinkCartao({
          vendaId: venda.id,
          pacienteNome: venda.pacienteNome,
          pacienteCpf: venda.pacienteCpf,
          pacienteEmail: venda.pacienteEmail,
          valor,
          parcelasMax: venda.parcelasMax,
          numeroCaixa: venda.numeroCaixa,
        });
  await transicionar(venda, "LINK_GERADO", {
    linkPagamento: link.url,
    pagamentoIdExterno: link.idExterno,
    pagamentoExpiraEm: link.expiraEm ?? null,
    operadoraCartao: operadora,
  });
  await registrarEvento(venda.id, "LINK_GERADO", `Link de cartao criado na ${nomeOp}.`, userId, link);
}

export async function confirmarPagamento(
  vendaId: string,
  info: { valorPago?: number; pagoEm?: Date; origem: string; userId?: string | null; dados?: unknown },
) {
  const venda = await carregar(vendaId);
  if (venda.status === "PAGO" || venda.status === "FATURANDO" || venda.status === "FATURADO") return venda;

  await transicionar(venda, "PAGO", {
    pagoEm: info.pagoEm ?? new Date(),
    valorPago: info.valorPago ?? Number(venda.valor),
  });
  await registrarEvento(venda.id, "PAGAMENTO_CONFIRMADO", `Pagamento confirmado (${info.origem}).`, info.userId, info.dados);

  if (process.env.AUTO_FATURAR === "true" && pendenciasNf(venda).length === 0) {
    try {
      await faturar(venda.id, null);
    } catch (error) {
      console.error("Falha no faturamento automatico", error);
    }
  }
  return carregar(vendaId);
}

/** Usado quando o webhook nao chegou: pergunta ao banco se o Pix foi pago. */
export async function verificarPix(vendaId: string, userId: string) {
  const venda = await carregar(vendaId);
  if (venda.formaPagamento !== "PIX" || !venda.pagamentoIdExterno) throw new Error("Esta venda nao tem cobranca Pix.");
  const r = await consultarCobrancaPix(venda.pagamentoIdExterno);
  if (!r.pago) {
    await registrarEvento(venda.id, "PIX_CONSULTADO", "Pix ainda nao foi pago.", userId);
    return false;
  }
  await confirmarPagamento(venda.id, { valorPago: r.valorPago, pagoEm: r.pagoEm, origem: "consulta ao banco", userId, dados: r.bruto });
  return true;
}

async function aplicarRespostaProtheus(vendaId: string, r: RespostaFaturamento, userId: string | null) {
  const comum = {
    protheusCliente: r.cliente ?? undefined,
    protheusLoja: r.loja ?? undefined,
    protheusPedido: r.pedido ?? undefined,
    nfNumero: r.notaFiscal?.numero ?? undefined,
    nfSerie: r.notaFiscal?.serie ?? undefined,
    nfChave: r.notaFiscal?.chave ?? undefined,
    nfStatus: r.status,
    nfMensagem: r.mensagem ?? null,
  };

  if (r.status === "AUTORIZADA") {
    await prisma.venda.updateMany({ where: { id: vendaId, status: "FATURANDO" }, data: { ...comum, status: "FATURADO", faturadoEm: new Date() } });
    await registrarEvento(vendaId, "NF_AUTORIZADA", `NF-e ${r.notaFiscal?.numero ?? ""} autorizada.`, userId, r);
  } else if (r.status === "PROCESSANDO") {
    await prisma.venda.update({ where: { id: vendaId }, data: comum });
    await registrarEvento(vendaId, "NF_PROCESSANDO", "Protheus recebeu; NF-e em transmissao.", userId, r);
  } else {
    await prisma.venda.updateMany({ where: { id: vendaId, status: "FATURANDO" }, data: { ...comum, status: "ERRO_FATURAMENTO" } });
    await registrarEvento(vendaId, "NF_ERRO", `Protheus devolveu ${r.status}: ${r.mensagem ?? "sem mensagem"}`, userId, r);
  }
}

export async function faturar(vendaId: string, userId: string | null) {
  const venda = await carregar(vendaId);
  const faltando = pendenciasNf(venda);
  if (faltando.length) throw new Error(`Faltam dados para a NF-e: ${faltando.join(", ")}.`);

  await transicionar(venda, "FATURANDO");
  await registrarEvento(venda.id, "FATURAMENTO_INICIADO", "Envio ao Protheus iniciado.", userId);

  try {
    const r = await faturarNoProtheus({
      idExterno: venda.id,
      origem: "DIRECTPAY",
      operacao: process.env.PROTHEUS_OPERACAO_DIRECTPAY ?? "DIRECTPAY",
      cliente: {
        tipoPessoa: "F",
        documento: venda.pacienteCpf!,
        nome: venda.pacienteNome,
        email: venda.pacienteEmail,
        telefone: venda.pacienteTelefone,
        cep: venda.cep!,
        logradouro: venda.logradouro!,
        numero: venda.numero!,
        complemento: venda.complemento,
        bairro: venda.bairro!,
        cidade: venda.cidade!,
        uf: venda.uf!,
        codigoMunicipio: venda.codigoMunicipio!,
      },
      itens: [
        {
          produto: process.env.PROTHEUS_PRODUTO ?? "",
          descricao: `Tratamento - caso ${venda.numeroCaixa}`,
          quantidade: 1,
          valorUnitario: Number(venda.valorPago ?? venda.valor),
        },
      ],
      referencia: { numeroCaixa: venda.numeroCaixa, dentista: venda.dentistaNome },
      pagamento: {
        forma: venda.formaPagamento,
        parcelas: venda.parcelasMax,
        idTransacao: venda.pagamentoIdExterno,
        data: venda.pagoEm,
      },
    });
    await aplicarRespostaProtheus(venda.id, r, userId);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await prisma.venda.updateMany({ where: { id: venda.id, status: "FATURANDO" }, data: { status: "ERRO_FATURAMENTO", nfMensagem: msg } });
    await registrarEvento(venda.id, "NF_ERRO", msg, userId, error instanceof IntegrationError ? error.detalhe : undefined);
    throw new Error(`Falha ao faturar: ${msg}`);
  }
}

export async function atualizarStatusNf(vendaId: string, userId: string) {
  const venda = await carregar(vendaId);
  if (venda.status !== "FATURANDO") throw new Error("So da para consultar vendas em faturamento.");
  const r = await consultarFaturamento(venda.id);
  await aplicarRespostaProtheus(venda.id, r, userId);
}

export async function cancelar(vendaId: string, userId: string, motivo: string) {
  const venda = await carregar(vendaId);
  await transicionar(venda, "CANCELADO");
  await registrarEvento(venda.id, "CANCELADA", `Cancelada: ${motivo || "sem motivo"}`, userId);
}
