import { prisma } from "@/lib/prisma";
import { autorizarIntegracao } from "@/lib/integracao/auth";
import { resumoVenda } from "@/lib/integracao/pre-vendas";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const venda = await prisma.venda.findUnique({ where: { id: (await ctx.params).id } });
  if (!venda) return Response.json({ mensagem: "Pre-venda nao encontrada." }, { status: 404 });
  return Response.json({ preVenda: resumoVenda(venda) });
}
