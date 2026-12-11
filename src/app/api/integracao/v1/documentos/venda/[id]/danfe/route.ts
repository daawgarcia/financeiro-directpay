import { respostaDanfe } from "@/lib/documentos";
import { autorizarIntegracao } from "@/lib/integracao/auth";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  return respostaDanfe("venda", (await ctx.params).id);
}
