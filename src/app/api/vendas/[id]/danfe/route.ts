import { getSession } from "@/lib/auth";
import { respostaDanfe } from "@/lib/documentos";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("unauthorized", { status: 401 });
  const { id } = await ctx.params;
  return respostaDanfe("venda", id);
}
