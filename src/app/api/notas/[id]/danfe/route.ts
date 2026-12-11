import { getSession, isFinanceiro } from "@/lib/auth";
import { baixarDanfe, protheusMode } from "@/lib/integrations/protheus";
import { prisma } from "@/lib/prisma";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isFinanceiro(session.role)) return new Response("unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const nota = await prisma.notaAvulsa.findUnique({ where: { id } });
  if (!nota || nota.status !== "FATURADO" || protheusMode() !== "api") return new Response("DANFE indisponivel", { status: 404 });
  const res = await baixarDanfe(nota.id);
  if (!res.ok) return new Response("Protheus nao devolveu o DANFE", { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="danfe-${nota.nfNumero ?? nota.id}.pdf"` } });
}
