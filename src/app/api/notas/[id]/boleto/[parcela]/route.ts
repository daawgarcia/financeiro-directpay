import { getSession, isFinanceiro } from "@/lib/auth";
import { baixarBoleto, protheusMode } from "@/lib/integrations/protheus";
import { prisma } from "@/lib/prisma";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; parcela: string }> }) {
  const session = await getSession();
  if (!session || !isFinanceiro(session.role)) return new Response("unauthorized", { status: 401 });
  const { id, parcela } = await ctx.params;
  const nota = await prisma.notaAvulsa.findUnique({ where: { id } });
  if (!nota || nota.status !== "FATURADO" || protheusMode() !== "api") return new Response("Boleto indisponivel", { status: 404 });
  const res = await baixarBoleto(nota.id, parcela);
  if (!res.ok) return new Response("Protheus nao devolveu o boleto", { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="boleto-${nota.nfNumero ?? nota.id}-${parcela}.pdf"` } });
}
