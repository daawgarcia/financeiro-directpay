import { timingSafeEqual } from "node:crypto";

/**
 * Autenticacao das chamadas do CRM: header "Authorization: Bearer <INTEGRACAO_TOKEN>".
 * Sem INTEGRACAO_TOKEN configurado a API fica desligada.
 */
export function autorizarIntegracao(req: Request): Response | null {
  const esperado = process.env.INTEGRACAO_TOKEN ?? "";
  if (esperado.length < 24) return Response.json({ mensagem: "Integracao desligada (INTEGRACAO_TOKEN nao configurado)." }, { status: 503 });
  const recebido = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return Response.json({ mensagem: "Token invalido." }, { status: 401 });
  return null;
}
