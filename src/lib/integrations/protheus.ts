/**
 * Cliente dos endpoints REST que a consultoria vai criar no Protheus.
 * Contrato completo em docs/ESPECIFICACAO_PROTHEUS.md.
 *
 * PROTHEUS_MODE=mock -> simula cliente, pedido e NF-e (para testar o fluxo)
 * PROTHEUS_MODE=api  -> chama PROTHEUS_BASE_URL (mesma URL do REST usada no credenciamento)
 */
import { IntegrationError, readJson } from "./http";
import { onlyDigits } from "../validators";

export type ClienteFaturamento = {
  tipoPessoa: "F" | "J";
  documento: string;
  nome: string;
  inscricaoEstadual?: string | null;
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

export type ItemFaturamento = {
  produto: string;
  descricao?: string | null;
  quantidade: number;
  valorUnitario: number;
};

/** Contrato generico: serve ao Direct Pay e ao modulo de NF avulsa. */
export type DadosFaturamento = {
  idExterno: string;
  origem: "DIRECTPAY" | "AVULSA";
  /** Tipo de operacao: o Protheus escolhe TES, natureza e serie por ela. */
  operacao: string;
  cliente: ClienteFaturamento;
  itens: ItemFaturamento[];
  condicaoPagamento?: string | null;
  observacao?: string | null;
  referencia?: { numeroCaixa?: string; dentista?: string };
  pagamento?: {
    forma: "CARTAO" | "PIX";
    parcelas: number;
    idTransacao?: string | null;
    data?: Date | null;
  };
};

export type RespostaFaturamento = {
  status: "PROCESSANDO" | "AUTORIZADA" | "REJEITADA" | "ERRO";
  cliente?: string;
  loja?: string;
  pedido?: string;
  notaFiscal?: { numero?: string; serie?: string; chave?: string };
  /** Titulos a receber gerados pela condicao de pagamento (boleto via CNAB do Protheus). */
  boletos?: Boleto[];
  mensagem?: string;
};

export type Boleto = {
  parcela: string;
  vencimento: string;
  valor: number;
  nossoNumero?: string;
  linhaDigitavel?: string;
  situacao?: string;
};

export function protheusMode() {
  return (process.env.PROTHEUS_MODE ?? "mock").toLowerCase();
}

/**
 * Autenticacao igual a da integracao de credenciamento que ja roda na VPS (protheus-integracao):
 * OAuth2 do REST do Protheus em {PROTHEUS_BASE_URL}/api/oauth2/v1/token (grant_type=password),
 * depois Bearer. PROTHEUS_TOKEN_MODO: url (padrao), corpo ou cabecalho. PROTHEUS_AUTH=basic usa Basic Auth.
 */
let tokenCache: { token: string; expira: number } | null = null;

function config() {
  const base = process.env.PROTHEUS_BASE_URL?.replace(/\/$/, "");
  const user = process.env.PROTHEUS_USER;
  const pass = process.env.PROTHEUS_PASSWORD;
  if (!base || !user || !pass) throw new IntegrationError("Protheus", "PROTHEUS_BASE_URL, PROTHEUS_USER e PROTHEUS_PASSWORD nao configurados");
  return { base, user, pass, timeout: Number(process.env.PROTHEUS_TIMEOUT_MS ?? 60000) };
}

async function obterToken(forcar = false) {
  if (!forcar && tokenCache && tokenCache.expira > Date.now() + 30_000) return tokenCache.token;
  const { base, user, pass, timeout } = config();
  const url = `${base}/api/oauth2/v1/token`;
  const modo = process.env.PROTHEUS_TOKEN_MODO ?? "url";
  let res: Response;
  if (modo === "corpo") {
    res = await fetch(`${url}?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: user, password: pass }).toString(),
      signal: AbortSignal.timeout(timeout),
    });
  } else if (modo === "cabecalho") {
    res = await fetch(`${url}?grant_type=password`, { method: "POST", headers: { username: user, password: pass }, signal: AbortSignal.timeout(timeout) });
  } else {
    const q = new URLSearchParams({ grant_type: "password", username: user, password: pass });
    res = await fetch(`${url}?${q}`, { method: "POST", signal: AbortSignal.timeout(timeout) });
  }
  const body = (await readJson(res, "Protheus")) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new IntegrationError("Protheus", "falha ao obter token");
  tokenCache = { token: body.access_token, expira: Date.now() + (body.expires_in ?? 3000) * 1000 };
  return body.access_token;
}

async function authHeader(forcar = false): Promise<Record<string, string>> {
  if ((process.env.PROTHEUS_AUTH ?? "oauth2") === "basic") {
    const { user, pass } = config();
    return { Authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64") };
  }
  return { Authorization: `Bearer ${await obterToken(forcar)}` };
}

function caminho(sufixo: string) {
  const prefixo = (process.env.PROTHEUS_PATH_PREFIX ?? "/ea/v1/directpay").replace(/\/$/, "");
  return prefixo + sufixo;
}

async function protheusFetch(method: string, path: string, body?: unknown, repetiu = false): Promise<Response> {
  const { base, timeout } = config();
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(await authHeader(repetiu)),
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json; charset=utf-8" } : {}),
      ...(process.env.PROTHEUS_TENANT_ID ? { tenantId: process.env.PROTHEUS_TENANT_ID } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  if (res.status === 401 && !repetiu && (process.env.PROTHEUS_AUTH ?? "oauth2") !== "basic") {
    return protheusFetch(method, path, body, true);
  }
  return res;
}

/** Erros no mesmo formato do endpoint de dentistas: { mensagem, detalhes: [{ campo, mensagem }] }. */
async function protheusRequest(method: string, path: string, body?: unknown) {
  const res = await protheusFetch(method, path, body);
  if (res.ok) return readJson(res, "Protheus");
  const texto = await res.text();
  let dados: { mensagem?: string; detalhes?: { campo: string; mensagem: string }[] } = {};
  try {
    dados = JSON.parse(texto);
  } catch {
    dados = { mensagem: texto.slice(0, 300) };
  }
  const detalhes = Array.isArray(dados.detalhes) ? dados.detalhes.map((d) => `${d.campo}: ${d.mensagem}`).join("; ") : "";
  throw new IntegrationError("Protheus", [dados.mensagem, detalhes].filter(Boolean).join(" - ") || `HTTP ${res.status}`, dados);
}

export function montarPayload(d: DadosFaturamento) {
  return {
    idExterno: d.idExterno,
    origem: d.origem,
    operacao: d.operacao,
    cliente: {
      ...d.cliente,
      documento: onlyDigits(d.cliente.documento),
      inscricaoEstadual: d.cliente.inscricaoEstadual ? d.cliente.inscricaoEstadual.trim().toUpperCase() : null,
      cep: onlyDigits(d.cliente.cep),
      telefone: onlyDigits(d.cliente.telefone),
      // 5 digitos, sem o codigo da UF (mesmo padrao do endpoint de dentistas)
      codigoMunicipio: onlyDigits(d.cliente.codigoMunicipio).slice(-5),
    },
    itens: d.itens.map((i, idx) => ({
      item: idx + 1,
      produto: i.produto,
      descricao: i.descricao ?? null,
      quantidade: Number(i.quantidade),
      valorUnitario: Number(i.valorUnitario.toFixed(2)),
    })),
    condicaoPagamento: d.condicaoPagamento ?? null,
    observacao: d.observacao ?? null,
    referencia: d.referencia ?? null,
    pagamento: d.pagamento
      ? {
          forma: d.pagamento.forma,
          parcelas: d.pagamento.parcelas,
          idTransacao: d.pagamento.idTransacao ?? null,
          data: d.pagamento.data ? d.pagamento.data.toISOString().slice(0, 10) : null,
        }
      : null,
  };
}

/** Cria (ou reaproveita) cliente, pedido e NF-e. Idempotente por idExterno. */
export async function faturarNoProtheus(d: DadosFaturamento): Promise<RespostaFaturamento> {
  if (protheusMode() === "mock") {
    const n = String(Math.floor(Math.random() * 900000) + 100000);
    return {
      status: "AUTORIZADA",
      cliente: "C" + onlyDigits(d.cliente.documento).slice(0, 5),
      loja: "01",
      pedido: "P" + n,
      notaFiscal: { numero: n, serie: "1", chave: "MOCK" + n.padStart(40, "0") },
      boletos: /BOL/i.test(d.condicaoPagamento ?? "")
        ? [
            {
              parcela: "1",
              vencimento: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
              valor: d.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0),
              nossoNumero: "MOCK" + n,
              linhaDigitavel: "10490.00000 00000.000000 00000.000000 0 00000000000000",
              situacao: "AGUARDANDO_REGISTRO",
            },
          ]
        : undefined,
      mensagem: "Simulacao (PROTHEUS_MODE=mock)",
    };
  }
  return (await protheusRequest("POST", caminho("/faturamentos"), montarPayload(d))) as RespostaFaturamento;
}

export async function consultarFaturamento(idExterno: string): Promise<RespostaFaturamento> {
  if (protheusMode() === "mock") return { status: "AUTORIZADA", mensagem: "Simulacao" };
  return (await protheusRequest("GET", caminho(`/faturamentos/${encodeURIComponent(idExterno)}`))) as RespostaFaturamento;
}

/** Repassa o PDF do DANFE vindo do Protheus. */
export async function baixarDanfe(idExterno: string): Promise<Response> {
  return protheusFetch("GET", caminho(`/faturamentos/${encodeURIComponent(idExterno)}/danfe`));
}

/** PDF do boleto de uma parcela, gerado pelo Protheus. */
export async function baixarBoleto(idExterno: string, parcela: string): Promise<Response> {
  return protheusFetch("GET", caminho(`/faturamentos/${encodeURIComponent(idExterno)}/boletos/${encodeURIComponent(parcela)}/pdf`));
}
