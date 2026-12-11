import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { consultarCobrancaPix } from "@/lib/integrations/pix";
import { confirmarPagamento, registrarEvento } from "@/lib/vendas";

/**
 * Webhook Pix (padrao Bacen). Registre no banco a URL
 *   https://SEU-DOMINIO/api/webhooks/pix/{PIX_WEBHOOK_TOKEN}
 * O banco chama essa URL com "/pix" no final; as duas formas sao aceitas.
 * Por seguranca, o pagamento so e confirmado depois de consultar a cobranca no banco.
 */
function tokenOk(recebido: string | undefined) {
  const esperado = process.env.PIX_WEBHOOK_TOKEN ?? "";
  if (!esperado || !recebido) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request, ctx: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await ctx.params;
  if (!tokenOk(slug[0])) return new Response("forbidden", { status: 403 });

  const body = (await request.json().catch(() => null)) as { pix?: { txid?: string }[] } | null;
  const itens = body?.pix ?? [];

  for (const item of itens) {
    if (!item.txid) continue;
    const venda = await prisma.venda.findUnique({ where: { pagamentoIdExterno: item.txid } });
    if (!venda) continue;
    try {
      const r = await consultarCobrancaPix(item.txid);
      if (r.pago) {
        await confirmarPagamento(venda.id, { valorPago: r.valorPago, pagoEm: r.pagoEm, origem: "webhook Pix", dados: item });
      }
    } catch (error) {
      await registrarEvento(venda.id, "WEBHOOK_ERRO", `Erro ao processar webhook Pix: ${error instanceof Error ? error.message : error}`);
    }
  }
  return Response.json({ ok: true });
}
