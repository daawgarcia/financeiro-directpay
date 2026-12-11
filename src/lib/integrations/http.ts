import { readFileSync } from "node:fs";
import { Agent } from "undici";

let mtlsAgent: Agent | null = null;

/** Agente HTTPS com certificado de cliente (mTLS), exigido pelas APIs Pix dos bancos. */
export function getPixAgent() {
  if (mtlsAgent) return mtlsAgent;
  const certPath = process.env.PIX_CERT_PATH;
  const keyPath = process.env.PIX_KEY_PATH;
  if (!certPath || !keyPath) {
    throw new Error("PIX_CERT_PATH e PIX_KEY_PATH precisam apontar para o certificado do banco.");
  }
  mtlsAgent = new Agent({
    connect: {
      cert: readFileSync(certPath),
      key: readFileSync(keyPath),
      passphrase: process.env.PIX_KEY_PASSPHRASE || undefined,
      ca: process.env.PIX_CA_PATH ? readFileSync(process.env.PIX_CA_PATH) : undefined,
    },
  });
  return mtlsAgent;
}

export class IntegrationError extends Error {
  constructor(
    public readonly sistema: string,
    message: string,
    public readonly detalhe?: unknown,
  ) {
    super(`${sistema}: ${message}`);
  }
}

export async function readJson(res: Response, sistema: string) {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new IntegrationError(sistema, `HTTP ${res.status}`, body);
  }
  return body;
}
