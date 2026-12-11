import { prisma } from "@/lib/prisma";
import { autorizarIntegracao } from "@/lib/integracao/auth";
import { z } from "zod";
import { resumoVenda, vincularDentista } from "@/lib/integracao/pre-vendas";
import { vendaSchema } from "@/lib/venda-schema";

const dentistaSchema = vendaSchema
  .pick({ dentistaNome: true, dentistaCro: true, dentistaDocumento: true })
  .extend({ vendedor: z.string().trim().min(1).max(200) });

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const venda = await prisma.venda.findUnique({ where: { id: (await ctx.params).id } });
  if (!venda) return Response.json({ mensagem: "Pre-venda nao encontrada." }, { status: 404 });
  return Response.json({ preVenda: resumoVenda(venda) });
}

/** Vincula o dentista depois: { dentistaNome, dentistaCro?, dentistaDocumento?, vendedor }. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const parsed = dentistaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ mensagem: parsed.error.issues.map((i) => i.message).join(" · ") }, { status: 422 });
  const { vendedor, ...d } = parsed.data;
  const venda = await vincularDentista((await ctx.params).id, d, vendedor);
  if (!venda) return Response.json({ mensagem: "Pre-venda nao encontrada." }, { status: 404 });
  return Response.json({ preVenda: resumoVenda(venda) });
}
