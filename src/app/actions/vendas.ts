"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isFinanceiro, requireSession, type SessionPayload } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { podeEditarDados } from "@/lib/status";
import { parseValor } from "@/lib/validators";
import { validarVenda } from "@/lib/venda-schema";
import { pixMode } from "@/lib/integrations/pix";
import * as fluxo from "@/lib/vendas";

function lerForm(formData: FormData) {
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") obj[k] = v;
  return validarVenda(obj);
}

function voltar(path: string, params: { ok?: string; erro?: string }): never {
  const q = new URLSearchParams(params as Record<string, string>).toString();
  redirect(`${path}?${q}`);
}

async function carregarComPermissao(id: string, session: SessionPayload) {
  const venda = await prisma.venda.findUnique({ where: { id } });
  if (!venda) voltar("/vendas", { erro: "Venda nao encontrada." });
  if (!isFinanceiro(session.role) && venda.createdById !== session.userId) voltar("/vendas", { erro: "Sem permissao." });
  return venda;
}

export async function criarVendaAction(formData: FormData) {
  const session = await requireSession();
  const r = lerForm(formData);
  if (r.erro) voltar("/vendas/nova", { erro: r.erro });
  const venda = await prisma.venda.create({ data: { ...r.data!, createdById: session.userId } });
  await fluxo.registrarEvento(venda.id, "CRIADA", "Pre-venda cadastrada.", session.userId);
  voltar(`/vendas/${venda.id}`, { ok: "Pre-venda cadastrada. O financeiro ja consegue ver." });
}

export async function atualizarVendaAction(id: string, formData: FormData) {
  const session = await requireSession();
  const venda = await carregarComPermissao(id, session);
  const comercialPode = venda.status === "PRE_VENDA" || venda.status === "LINK_GERADO";
  if (!podeEditarDados(venda.status) || (!isFinanceiro(session.role) && !comercialPode)) {
    voltar(`/vendas/${id}`, { erro: "Esta venda nao pode mais ser editada." });
  }
  const r = lerForm(formData);
  if (r.erro) voltar(`/vendas/${id}/editar`, { erro: r.erro });
  // Valor e forma de pagamento nao mudam depois que o link existe.
  const travaPagamento = venda.status !== "PRE_VENDA";
  const data = travaPagamento
    ? { ...r.data!, valor: venda.valor, formaPagamento: venda.formaPagamento, parcelasMax: venda.parcelasMax }
    : r.data!;
  await prisma.venda.update({ where: { id }, data });
  await fluxo.registrarEvento(id, "EDITADA", "Dados atualizados.", session.userId);
  voltar(`/vendas/${id}`, { ok: travaPagamento ? "Dados atualizados (valor e forma de pagamento ficam travados apos o link)." : "Dados atualizados." });
}

async function executar(id: string, fn: (s: SessionPayload) => Promise<unknown>, ok: string) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  try {
    await fn(session);
  } catch (error) {
    voltar(`/vendas/${id}`, { erro: error instanceof Error ? error.message : "Erro inesperado." });
  }
  revalidatePath(`/vendas/${id}`);
  voltar(`/vendas/${id}`, { ok });
}

export async function gerarLinkAction(id: string, formData: FormData) {
  await executar(id, (s) => fluxo.gerarLinkPagamento(id, s.userId, String(formData.get("linkManual") ?? ""), String(formData.get("operadora") ?? "")), "Link de pagamento pronto para enviar.");
}

export async function marcarPagoAction(id: string, formData: FormData) {
  const valor = parseValor(String(formData.get("valorPago") ?? ""));
  const data = String(formData.get("pagoEm") ?? "");
  await executar(
    id,
    (s) =>
      fluxo.confirmarPagamento(id, {
        valorPago: Number.isFinite(valor) && valor > 0 ? valor : undefined,
        pagoEm: data ? new Date(`${data}T12:00:00-03:00`) : undefined,
        origem: "confirmado manualmente",
        userId: s.userId,
      }),
    "Pagamento confirmado.",
  );
}

export async function simularPagamentoAction(id: string) {
  if (pixMode() !== "mock") voltar(`/vendas/${id}`, { erro: "Simulacao so existe no modo de teste." });
  await executar(id, (s) => fluxo.confirmarPagamento(id, { origem: "simulacao de teste", userId: s.userId }), "Pagamento simulado.");
}

export async function verificarPixAction(id: string) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  let pago = false;
  try {
    pago = await fluxo.verificarPix(id, session.userId);
  } catch (error) {
    voltar(`/vendas/${id}`, { erro: error instanceof Error ? error.message : "Erro ao consultar o banco." });
  }
  voltar(`/vendas/${id}`, pago ? { ok: "Pix confirmado pelo banco." } : { erro: "O banco ainda nao registrou o pagamento." });
}

export async function faturarAction(id: string) {
  await executar(id, (s) => fluxo.faturar(id, s.userId), "Enviado ao Protheus.");
}

export async function consultarNfAction(id: string) {
  await executar(id, (s) => fluxo.atualizarStatusNf(id, s.userId), "Status da NF-e atualizado.");
}

export async function cancelarAction(id: string, formData: FormData) {
  await executar(id, (s) => fluxo.cancelar(id, s.userId, String(formData.get("motivo") ?? "")), "Venda cancelada.");
}
