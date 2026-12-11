import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { lerWebhookSaudeService } from "@/lib/integrations/saude-service";
import { confirmarPagamento, registrarEvento } from "@/lib/vendas";
import { confirmarPagamentoNota, eventoNota } from "@/lib/notas";

function tokenOk(recebido: string) {
  const esperado = process.env.SAUDE_SERVICE_WEBHOOK_TOKEN ?? "";
  if (!esperado) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!tokenOk(token)) return new Response("forbidden", { status: 403 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const info = lerWebhookSaudeService(body);
  if (!info.idExterno) return Response.json({ ok: true, ignorado: "sem id" });

  const venda = await prisma.venda.findUnique({ where: { pagamentoIdExterno: info.idExterno } });
  if (!venda) {
    const nota = await prisma.notaAvulsa.findUnique({ where: { pagamentoIdExterno: info.idExterno } });
    if (!nota) return Response.json({ ok: true, ignorado: "cobranca nao encontrada" });
    if (info.pago) await confirmarPagamentoNota(nota.id, { valorPago: info.valorPago, origem: "webhook Saude Service", dados: body });
    else await eventoNota(nota.id, "WEBHOOK_SAUDE_SERVICE", "Notificacao recebida sem pagamento confirmado.", null, body);
    return Response.json({ ok: true });
  }

  if (info.pago) {
    await confirmarPagamento(venda.id, { valorPago: info.valorPago, origem: "webhook Saude Service", dados: body });
  } else {
    await registrarEvento(venda.id, "WEBHOOK_SAUDE_SERVICE", "Notificacao recebida sem pagamento confirmado.", null, body);
  }
  return Response.json({ ok: true });
}
