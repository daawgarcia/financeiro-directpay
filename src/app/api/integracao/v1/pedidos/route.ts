import { prisma } from "@/lib/prisma";
import { autorizarIntegracao } from "@/lib/integracao/auth";
import { criarPedidoCrm2, pedidoSchema, resumoPedido } from "@/lib/integracao/pedidos";

/** Situacao dos pedidos do CRM 2.0. ?ids=CRM2-1,CRM2-2 (ate 200). */
export async function GET(req: Request) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 200);
  if (!ids.length) return Response.json({ pedidos: [] });
  const notas = await prisma.notaAvulsa.findMany({ where: { pedidoExterno: { in: ids } }, include: { itens: true } });
  return Response.json({ pedidos: notas.map(resumoPedido) });
}

/** Recebe um pedido do CRM 2.0 (botao Ganho). Repetir o mesmo pedidoExterno devolve o que ja existe. */
export async function POST(req: Request) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ mensagem: "JSON invalido." }, { status: 400 });
  }
  const r = pedidoSchema.safeParse(body);
  if (!r.success) {
    return Response.json({ mensagem: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" · ") }, { status: 422 });
  }
  const { nota, criada } = await criarPedidoCrm2(r.data);
  return Response.json({ pedido: resumoPedido(nota) }, { status: criada ? 201 : 200 });
}
