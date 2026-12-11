import { getSession } from "@/lib/auth";
import { respostaBoleto } from "@/lib/documentos";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; parcela: string }> }) {
  if (!(await getSession())) return new Response("unauthorized", { status: 401 });
  const { id, parcela } = await ctx.params;
  return respostaBoleto(id, parcela);
}
