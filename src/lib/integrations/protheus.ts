/**
 * Cliente dos endpoints REST que a consultoria vai criar no Protheus.
 * Contrato completo em docs/ESPECIFICACAO_PROTHEUS.md.
 *
 * PROTHEUS_MODE=mock -> simula cliente, pedido e NF-e (para testar o fluxo)
 * PROTHEUS_MODE=api  -> chama PROTHEUS_BASE_URL com usuario/senha do REST
 */
import { IntegrationError, readJson } from "./http";
import { onlyDigits } from "../validators";

export type DadosFaturamento = {
  idExterno: string;
  numeroCaixa: string;
  dentistaNome: string;
  cliente: {
    cpf: string;
    nome: string;
    email?: string | null;
    telefone?: string | null;
    cep: string;
    logradouro: string;
    numero: string;
    complemento?: string | null;
    bairro: string;
    cidade: string;
    uf: string;
    codigoMunicipio: string;
  };
  valor: number;
  formaPagamento: "CARTAO" | "PIX";
  parcelas: number;
  pagamentoIdExterno?: string | null;
  pagoEm?: Date | null;
};

export type RespostaFaturamento = {
  status: "PROCESSANDO" | "AUTORIZADA" | "REJEITADA" | "ERRO";
  cliente?: string;
  loja?: string;
  pedido?: string;
  notaFiscal?: { numero?: string; serie?: string; chave?: string };
  mensagem?: string;
};

export function protheusMode() {
  return (process.env.PROTHEUS_MODE ?? "mock").toLowerCase();
}

async function protheusRequest(method: string, path: string, body?: unknown) {
  const base = process.env.PROTHEUS_BASE_URL;
  const user = process.env.PROTHEUS_USER;
  const pass = process.env.PROTHEUS_PASSWORD;
  if (!base || !user || !pass) throw new IntegrationError("Protheus", "PROTHEUS_BASE_URL, PROTHEUS_USER e PROTHEUS_PASSWORD nao configurados");

  const res = await fetch(base.replace(/\/$/, "") + path, {
    method,
    headers: {
      Authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64"),
      "Content-Type": "application/json",
      ...(process.env.PROTHEUS_TENANT_ID ? { tenantId: process.env.PROTHEUS_TENANT_ID } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(Number(process.env.PROTHEUS_TIMEOUT_MS ?? 60000)),
  });
  return readJson(res, "Protheus");
}

export function montarPayload(d: DadosFaturamento) {
  return {
    idExterno: d.idExterno,
    numeroCaixa: d.numeroCaixa,
    dentista: d.dentistaNome,
    cliente: {
      ...d.cliente,
      cpf: onlyDigits(d.cliente.cpf),
      cep: onlyDigits(d.cliente.cep),
      telefone: onlyDigits(d.cliente.telefone),
      codigoMunicipio: onlyDigits(d.cliente.codigoMunicipio),
    },
    item: {
      produto: process.env.PROTHEUS_PRODUTO ?? "",
      quantidade: 1,
      valorUnitario: Number(d.valor.toFixed(2)),
    },
    pagamento: {
      forma: d.formaPagamento,
      parcelas: d.parcelas,
      idTransacao: d.pagamentoIdExterno ?? null,
      data: d.pagoEm ? d.pagoEm.toISOString().slice(0, 10) : null,
    },
  };
}

/** Cria (ou reaproveita) cliente, pedido e NF-e. Idempotente por idExterno. */
export async function faturarNoProtheus(d: DadosFaturamento): Promise<RespostaFaturamento> {
  if (protheusMode() === "mock") {
    const n = String(Math.floor(Math.random() * 900000) + 100000);
    return {
      status: "AUTORIZADA",
      cliente: "C" + onlyDigits(d.cliente.cpf).slice(0, 5),
      loja: "01",
      pedido: "P" + n,
      notaFiscal: { numero: n, serie: "1", chave: "MOCK" + n.padStart(40, "0") },
      mensagem: "Simulacao (PROTHEUS_MODE=mock)",
    };
  }
  return (await protheusRequest("POST", "/directpay/v1/faturamentos", montarPayload(d))) as RespostaFaturamento;
}

export async function consultarFaturamento(idExterno: string): Promise<RespostaFaturamento> {
  if (protheusMode() === "mock") return { status: "AUTORIZADA", mensagem: "Simulacao" };
  return (await protheusRequest("GET", `/directpay/v1/faturamentos/${encodeURIComponent(idExterno)}`)) as RespostaFaturamento;
}

/** URL interna que repassa o PDF do DANFE vindo do Protheus. */
export async function baixarDanfe(idExterno: string): Promise<Response> {
  const base = process.env.PROTHEUS_BASE_URL!;
  return fetch(`${base.replace(/\/$/, "")}/directpay/v1/faturamentos/${encodeURIComponent(idExterno)}/danfe`, {
    headers: {
      Authorization: "Basic " + Buffer.from(`${process.env.PROTHEUS_USER}:${process.env.PROTHEUS_PASSWORD}`).toString("base64"),
    },
  });
}
