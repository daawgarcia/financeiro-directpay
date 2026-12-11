/**
 * Pix com cobranca imediata (QR Code dinamico) seguindo o padrao da API Pix do Banco Central,
 * que os bancos (incluindo a Caixa) implementam: OAuth2 client_credentials + mTLS,
 * PUT /cob/{txid}, GET /cob/{txid} e webhook POST {url}/pix.
 * Referencia: https://bacen.github.io/pix-api/
 *
 * PIX_MODE=mock  -> gera um codigo falso para testes (botao "Simular pagamento" aparece na tela)
 * PIX_MODE=caixa -> chama a API do banco com as credenciais do .env
 */
import { randomBytes } from "node:crypto";
import { fetch as undiciFetch } from "undici";
import { getPixAgent, IntegrationError, readJson } from "./http";
import { onlyDigits } from "../validators";

export type CobrancaPix = {
  txid: string;
  copiaECola: string;
  expiraEm: Date;
};

export type ConsultaPix = {
  pago: boolean;
  valorPago?: number;
  pagoEm?: Date;
  bruto?: unknown;
};

type EntradaCobranca = {
  vendaId: string;
  pacienteNome: string;
  pacienteCpf?: string | null;
  valor: number;
  numeroCaixa: string;
};

export function pixMode() {
  return (process.env.PIX_MODE ?? "mock").toLowerCase();
}

/** txid: 26 a 35 caracteres alfanumericos (regra do Bacen). */
export function gerarTxid(vendaId: string) {
  const base = ("DP" + vendaId.replace(/[^a-zA-Z0-9]/g, "")).slice(0, 29);
  return (base + randomBytes(4).toString("hex")).slice(0, 35).padEnd(26, "0");
}

let tokenCache: { token: string; expira: number } | null = null;

async function getToken() {
  if (tokenCache && tokenCache.expira > Date.now() + 30_000) return tokenCache.token;
  const url = process.env.PIX_OAUTH_URL;
  const id = process.env.PIX_CLIENT_ID;
  const secret = process.env.PIX_CLIENT_SECRET;
  if (!url || !id || !secret) throw new IntegrationError("Pix", "PIX_OAUTH_URL, PIX_CLIENT_ID e PIX_CLIENT_SECRET nao configurados");

  const res = await undiciFetch(url, {
    method: "POST",
    dispatcher: getPixAgent(),
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: process.env.PIX_SCOPE ?? "cob.write cob.read" }).toString(),
  });
  const body = (await readJson(res as unknown as Response, "Pix")) as { access_token: string; expires_in?: number };
  tokenCache = { token: body.access_token, expira: Date.now() + (body.expires_in ?? 300) * 1000 };
  return body.access_token;
}

async function pixRequest(method: string, path: string, body?: unknown) {
  const base = process.env.PIX_BASE_URL;
  if (!base) throw new IntegrationError("Pix", "PIX_BASE_URL nao configurado");
  const res = await undiciFetch(base.replace(/\/$/, "") + path, {
    method,
    dispatcher: getPixAgent(),
    headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return readJson(res as unknown as Response, "Pix");
}

export async function criarCobrancaPix(e: EntradaCobranca): Promise<CobrancaPix> {
  const expiracao = Number(process.env.PIX_EXPIRACAO_SEGUNDOS ?? 86400);
  const txid = gerarTxid(e.vendaId);

  if (pixMode() === "mock") {
    return {
      txid,
      copiaECola: `00020126MOCK-PIX-${txid}-VALOR-${e.valor.toFixed(2)}5204000053039865802BR6304TEST`,
      expiraEm: new Date(Date.now() + expiracao * 1000),
    };
  }

  const chave = process.env.PIX_CHAVE;
  if (!chave) throw new IntegrationError("Pix", "PIX_CHAVE nao configurada");
  const cpf = onlyDigits(e.pacienteCpf);

  const resposta = (await pixRequest("PUT", `/cob/${txid}`, {
    calendario: { expiracao },
    ...(cpf.length === 11 ? { devedor: { cpf, nome: e.pacienteNome.slice(0, 200) } } : {}),
    valor: { original: e.valor.toFixed(2) },
    chave,
    solicitacaoPagador: `Esthetic Aligner - caso ${e.numeroCaixa}`.slice(0, 140),
  })) as { pixCopiaECola?: string; location?: string; calendario?: { criacao?: string } };

  if (!resposta.pixCopiaECola) {
    throw new IntegrationError("Pix", "o banco nao devolveu o codigo copia e cola", resposta);
  }
  return { txid, copiaECola: resposta.pixCopiaECola, expiraEm: new Date(Date.now() + expiracao * 1000) };
}

export async function consultarCobrancaPix(txid: string): Promise<ConsultaPix> {
  if (pixMode() === "mock") return { pago: false };
  const r = (await pixRequest("GET", `/cob/${txid}`)) as {
    status?: string;
    pix?: { valor: string; horario: string }[];
  };
  const pago = r.status === "CONCLUIDA" && Array.isArray(r.pix) && r.pix.length > 0;
  const total = pago ? r.pix!.reduce((s, p) => s + Number(p.valor), 0) : undefined;
  return { pago, valorPago: total, pagoEm: pago ? new Date(r.pix![0].horario) : undefined, bruto: r };
}
