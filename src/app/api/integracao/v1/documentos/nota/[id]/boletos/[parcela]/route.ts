import { respostaBoleto } from "@/lib/documentos";
import { autorizarIntegracao } from "@/lib/integracao/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string; parcela: string }> }) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const { id, parcela } = await ctx.params;
  return respostaBoleto(id, parcela);
}
