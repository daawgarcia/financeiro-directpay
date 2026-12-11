"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { atualizarNota, cancelarNota, confirmarPagamentoNota, emitirNota, eventoNota, gerarCobrancaNota, podeEditarNota, temCobranca, verificarPixNota } from "@/lib/notas";
import { pixMode } from "@/lib/integrations/pix";
import { lerOperadora, OPERADORA_LABEL, operadoraManual } from "@/lib/operadoras";
import { isValidCnpj, isValidCpf, onlyDigits, parseValor } from "@/lib/validators";

const FIN = ["ADMIN", "FINANCEIRO"] as const;
const opt = z.string().trim().max(200).optional().transform((v) => (v ? v : null));

const itemSchema = z.object({
  produto: z.string().trim().min(1, "Informe o codigo do produto em todos os itens").max(30),
  descricao: z.string().trim().max(200).optional().transform((v) => (v ? v : null)),
  quantidade: z.string().transform(parseValor).refine((n) => Number.isFinite(n) && n > 0, "Quantidade invalida"),
  valorUnitario: z.string().transform(parseValor).refine((n) => Number.isFinite(n) && n > 0, "Valor unitario invalido"),
});

const notaSchema = z
  .object({
    operacao: z.string().trim().min(1).max(30),
    tipoPessoa: z.enum(["F", "J"]),
    documento: z.string().transform(onlyDigits),
    nome: z.string().trim().min(3, "Informe o nome").max(200),
    inscricaoEstadual: opt,
    email: opt.refine((v) => !v || z.email().safeParse(v).success, "E-mail invalido"),
    telefone: opt.transform((v) => (v ? onlyDigits(v) : null)),
    cep: z.string().transform(onlyDigits).refine((v) => v.length === 8, "CEP invalido"),
    logradouro: z.string().trim().min(2, "Informe o logradouro"),
    numero: z.string().trim().min(1, "Informe o numero"),
    complemento: opt,
    bairro: z.string().trim().min(2, "Informe o bairro"),
    cidade: z.string().trim().min(2, "Informe a cidade"),
    uf: z.string().trim().length(2, "Informe a UF"),
    codigoMunicipio: z.string().transform(onlyDigits).refine((v) => v.length === 7, "Codigo IBGE invalido (preencha pelo CEP)"),
    condicaoPagamento: opt,
    formaCobranca: z.enum(["PROTHEUS", "PIX", "CARTAO"]).default("PROTHEUS"),
    parcelasMax: z.coerce.number().int().min(1).max(21).default(1),
    emitirQuando: z.enum(["PAGAMENTO", "AGORA"]).default("PAGAMENTO"),
    operadoraCartao: z.enum(["REDE", "SAUDE_SERVICE"]).optional(),
    observacoes: z.string().trim().max(2000).optional().transform((v) => (v ? v : null)),
    itens: z.string().transform((s, ctx) => {
      try {
        return JSON.parse(s);
      } catch {
        ctx.addIssue({ code: "custom", message: "Itens invalidos" });
        return z.NEVER;
      }
    }).pipe(z.array(itemSchema).min(1, "Inclua pelo menos um item").max(50)),
  })
  .refine((d) => (d.tipoPessoa === "F" ? isValidCpf(d.documento) : isValidCnpj(d.documento)), { message: "CPF/CNPJ invalido" });

function voltar(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params)}`);
}

function ler(formData: FormData) {
  const obj: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") obj[k] = v;
  const r = notaSchema.safeParse(obj);
  if (!r.success) return { erro: r.error.issues.map((i) => i.message).join(" · ") };
  const { itens, ...dados } = r.data;
  if (dados.formaCobranca !== "CARTAO") {
    dados.parcelasMax = 1;
    dados.operadoraCartao = undefined;
  }
  if (dados.formaCobranca === "PROTHEUS") dados.emitirQuando = "AGORA";
  const valorTotal = itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0);
  return {
    dados: { ...dados, valorTotal: Number(valorTotal.toFixed(2)) },
    itens: itens.map((i, ordem) => ({ ...i, ordem })),
    emitir: obj.acao === "emitir",
  };
}

async function talvezEmitir(id: string, emitir: boolean, userId: string) {
  if (!emitir) voltar(`/notas/${id}`, { ok: "Rascunho salvo." });
  const nota = await prisma.notaAvulsa.findUnique({ where: { id } });
  if (!nota) voltar("/notas", { erro: "Nota nao encontrada." });
  const cobra = nota.formaCobranca !== "PROTHEUS";
  const linkManual = nota.formaCobranca === "CARTAO" && operadoraManual(lerOperadora(nota.operadoraCartao, nota.parcelasMax));
  const msgs: string[] = [];
  try {
    if (!cobra || nota.emitirQuando === "AGORA") {
      await emitirNota(id, userId);
      msgs.push("Nota enviada ao Protheus.");
    }
    if (cobra && !linkManual) {
      await gerarCobrancaNota(id, userId);
      msgs.push(nota.emitirQuando === "PAGAMENTO" ? "Cobranca gerada. A NF sai sozinha quando o pagamento for confirmado." : "Cobranca gerada.");
    }
    if (cobra && linkManual) msgs.push(`Cole abaixo o link criado no portal da ${OPERADORA_LABEL[lerOperadora(nota.operadoraCartao, nota.parcelasMax)]}.`);
  } catch (error) {
    voltar(`/notas/${id}`, { erro: [...msgs, error instanceof Error ? error.message : "Erro inesperado."].join(" ") });
  }
  voltar(`/notas/${id}`, { ok: msgs.join(" ") });
}

export async function criarNotaAction(formData: FormData) {
  const s = await requireSession([...FIN]);
  const r = ler(formData);
  if (r.erro) voltar("/notas/nova", { erro: r.erro });
  const nota = await prisma.notaAvulsa.create({
    data: { ...r.dados!, createdById: s.userId, itens: { create: r.itens! } },
  });
  await eventoNota(nota.id, "CRIADA", "Nota cadastrada.", s.userId);
  await talvezEmitir(nota.id, r.emitir!, s.userId);
}

export async function editarNotaAction(id: string, formData: FormData) {
  const s = await requireSession([...FIN]);
  const nota = await prisma.notaAvulsa.findUnique({ where: { id } });
  if (!nota || !podeEditarNota(nota.status)) voltar(`/notas/${id}`, { erro: "Esta nota nao pode mais ser editada." });
  if (temCobranca(nota) || nota.pagoEm) voltar(`/notas/${id}`, { erro: "A cobranca ja foi gerada: cancele esta nota e crie outra para mudar os dados." });
  const r = ler(formData);
  if (r.erro) voltar(`/notas/${id}/editar`, { erro: r.erro });
  await prisma.$transaction([
    prisma.itemNota.deleteMany({ where: { notaId: id } }),
    prisma.notaAvulsa.update({ where: { id }, data: { ...r.dados!, itens: { create: r.itens! } } }),
  ]);
  await eventoNota(id, "EDITADA", "Dados atualizados.", s.userId);
  await talvezEmitir(id, r.emitir!, s.userId);
}

async function executar(id: string, fn: (userId: string) => Promise<unknown>, ok: string) {
  const s = await requireSession([...FIN]);
  try {
    await fn(s.userId);
  } catch (error) {
    voltar(`/notas/${id}`, { erro: error instanceof Error ? error.message : "Erro inesperado." });
  }
  voltar(`/notas/${id}`, { ok });
}

export async function emitirNotaAction(id: string) {
  await executar(id, (u) => emitirNota(id, u), "Nota enviada ao Protheus.");
}

export async function consultarNotaAction(id: string) {
  await executar(id, (u) => atualizarNota(id, u), "Status atualizado.");
}

export async function cancelarNotaAction(id: string, formData: FormData) {
  await executar(id, (u) => cancelarNota(id, u, String(formData.get("motivo") ?? "")), "Nota cancelada.");
}

export async function gerarCobrancaNotaAction(id: string, formData: FormData) {
  await executar(id, (u) => gerarCobrancaNota(id, u, String(formData.get("linkManual") ?? ""), String(formData.get("operadora") ?? "")), "Cobranca pronta para enviar ao cliente.");
}

export async function marcarNotaPagaAction(id: string, formData: FormData) {
  const valor = parseValor(String(formData.get("valorPago") ?? ""));
  const data = String(formData.get("pagoEm") ?? "");
  await executar(
    id,
    (u) =>
      confirmarPagamentoNota(id, {
        valorPago: Number.isFinite(valor) && valor > 0 ? valor : undefined,
        pagoEm: data ? new Date(`${data}T12:00:00-03:00`) : undefined,
        origem: "confirmado manualmente",
        userId: u,
      }),
    "Pagamento confirmado.",
  );
}

export async function simularPagamentoNotaAction(id: string) {
  if (pixMode() !== "mock") voltar(`/notas/${id}`, { erro: "Simulacao so existe no modo de teste." });
  await executar(id, (u) => confirmarPagamentoNota(id, { origem: "simulacao de teste", userId: u }), "Pagamento simulado.");
}

export async function verificarPixNotaAction(id: string) {
  const s = await requireSession([...FIN]);
  let pago = false;
  try {
    pago = await verificarPixNota(id, s.userId);
  } catch (error) {
    voltar(`/notas/${id}`, { erro: error instanceof Error ? error.message : "Erro ao consultar o banco." });
  }
  voltar(`/notas/${id}`, pago ? { ok: "Pix confirmado pelo banco." } : { erro: "O banco ainda nao registrou o pagamento." });
}
