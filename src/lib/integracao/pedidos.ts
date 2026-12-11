import type { ItemNota, NotaAvulsa } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../prisma";
import { eventoNota, PRODUTO_A_DEFINIR, pendenciasCadastro, STATUS_NOTA_LABEL, temCobranca } from "../notas";
import { operadoraPadrao } from "../operadoras";
import { onlyDigits } from "../validators";

/**
 * Pedidos do app CRM 2.0: o botao "Ganho" manda o pedido para ca e ele vira uma nota em rascunho
 * em Notas fiscais. O financeiro confere, completa o cadastro se precisar, gera a cobranca e emite.
 */
const USUARIO_CRM2 = "integracao-crm2";

const txt = (max: number) => z.string().trim().max(max).nullish().transform((v) => v ?? "");

export const pedidoSchema = z.object({
  pedidoExterno: z.string().trim().min(1).max(60),
  numero: z.coerce.number().int().positive(),
  vendedor: z.object({ usuario: z.string().trim().min(1).max(100), nome: z.string().trim().min(1).max(200) }),
  cliente: z.object({
    nome: z.string().trim().min(2).max(200),
    documento: txt(20).transform(onlyDigits),
    email: z.string().trim().max(200).nullish().transform((v) => (v && z.email().safeParse(v).success ? v : null)),
    telefone: txt(30).transform((v) => onlyDigits(v) || null),
    cep: txt(12).transform(onlyDigits),
    logradouro: txt(200),
    numero: txt(20),
    complemento: txt(100).transform((v) => v || null),
    bairro: txt(100),
    cidade: txt(100),
    uf: txt(2).transform((v) => v.toUpperCase()),
    codigoMunicipio: txt(7).transform(onlyDigits),
  }),
  itens: z
    .array(
      z.object({
        produto: txt(30).transform((v) => v || PRODUTO_A_DEFINIR),
        descricao: txt(200).transform((v) => v || null),
        quantidade: z.coerce.number().positive(),
        // Zero é aceito (produto sem preço no catálogo do CRM): a nota fica pendente até o financeiro pôr o valor.
        valorUnitario: z.coerce.number().nonnegative(),
      }),
    )
    .min(1)
    .max(50),
  formaPagamento: z.enum(["PIX", "BOLETO", "CREDIT_CARD", "INVOICED"]),
  parcelas: z.coerce.number().int().min(1).max(21).default(1),
  observacoes: txt(2000).transform((v) => v || null),
});
export type PedidoInput = z.infer<typeof pedidoSchema>;

async function usuarioCrm2() {
  return prisma.user.upsert({
    where: { username: USUARIO_CRM2 },
    update: {},
    create: { username: USUARIO_CRM2, name: "CRM 2.0", role: "COMERCIAL", active: false, passwordHash: "!" },
  });
}

/** Codigo IBGE (7 digitos) pelo CEP, para o cliente que chegou sem ele. */
async function ibgePorCep(cep: string): Promise<{ ibge?: string; logradouro?: string; bairro?: string; localidade?: string; uf?: string } | null> {
  if (cep.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { erro?: boolean; ibge?: string };
    return j.erro ? null : (j as never);
  } catch {
    return null;
  }
}

function condicaoBoleto(parcelas: number) {
  if (parcelas <= 1) return "BOL30";
  if (parcelas === 3) return "BOL3X";
  return null;
}

export async function criarPedidoCrm2(p: PedidoInput) {
  const existente = await prisma.notaAvulsa.findUnique({ where: { pedidoExterno: p.pedidoExterno }, include: { itens: true } });
  if (existente) return { nota: existente, criada: false };

  const c = { ...p.cliente };
  if (c.cep.length === 8 && (c.codigoMunicipio.length !== 7 || !c.cidade || !c.uf)) {
    const via = await ibgePorCep(c.cep);
    if (via) {
      if (c.codigoMunicipio.length !== 7 && via.ibge) c.codigoMunicipio = via.ibge;
      c.logradouro ||= via.logradouro ?? "";
      c.bairro ||= via.bairro ?? "";
      c.cidade ||= via.localidade ?? "";
      c.uf ||= via.uf ?? "";
    }
  }
  const tipoPessoa = c.documento.length === 14 ? "J" : "F";
  const forma = p.formaPagamento === "PIX" ? "PIX" : p.formaPagamento === "CREDIT_CARD" ? "CARTAO" : "PROTHEUS";
  const parcelas = forma === "CARTAO" ? p.parcelas : 1;
  const condicao = p.formaPagamento === "BOLETO" ? condicaoBoleto(p.parcelas) : null;
  const rotuloForma = { PIX: "Pix", BOLETO: "Boleto", CREDIT_CARD: "Cartao", INVOICED: "Faturado" }[p.formaPagamento];
  const obs = [
    `Pedido #${p.numero} do CRM 2.0 · vendedor ${p.vendedor.nome} · ${rotuloForma}${p.parcelas > 1 ? ` em ${p.parcelas}x` : ""}.`,
    p.formaPagamento === "BOLETO" && !condicao ? `Escolha a condicao do boleto em ${p.parcelas}x.` : null,
    p.formaPagamento === "INVOICED" ? "Faturado: escolha a condicao de pagamento." : null,
    p.observacoes,
  ]
    .filter(Boolean)
    .join("\n");
  const valorTotal = Number(p.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0).toFixed(2));
  const user = await usuarioCrm2();

  try {
    const nota = await prisma.notaAvulsa.create({
      data: {
        origem: "CRM2",
        pedidoExterno: p.pedidoExterno,
        vendedorExterno: p.vendedor.usuario,
        vendedorExternoNome: p.vendedor.nome,
        operacao: "VENDA",
        tipoPessoa,
        documento: c.documento,
        nome: c.nome,
        email: c.email,
        telefone: c.telefone,
        cep: c.cep,
        logradouro: c.logradouro,
        numero: c.numero,
        complemento: c.complemento,
        bairro: c.bairro,
        cidade: c.cidade,
        uf: c.uf,
        codigoMunicipio: c.codigoMunicipio,
        condicaoPagamento: condicao,
        formaCobranca: forma,
        parcelasMax: parcelas,
        operadoraCartao: forma === "CARTAO" ? operadoraPadrao(parcelas) : null,
        emitirQuando: forma === "PROTHEUS" ? "AGORA" : "PAGAMENTO",
        observacoes: obs,
        valorTotal,
        createdById: user.id,
        itens: { create: p.itens.map((i, ordem) => ({ ordem, produto: i.produto, descricao: i.descricao, quantidade: i.quantidade, valorUnitario: i.valorUnitario })) },
      },
      include: { itens: true },
    });
    await eventoNota(nota.id, "CRIADA", `Pedido #${p.numero} recebido do CRM 2.0 (vendedor ${p.vendedor.nome}).`, null);
    return { nota, criada: true };
  } catch (e) {
    // Duas chamadas ao mesmo tempo: a outra ja criou.
    const outra = await prisma.notaAvulsa.findUnique({ where: { pedidoExterno: p.pedidoExterno }, include: { itens: true } });
    if (outra) return { nota: outra, criada: false };
    throw e;
  }
}

/** Situacao do pedido para o CRM 2.0 mostrar e atualizar o status do pedido dele. */
export function resumoPedido(n: NotaAvulsa & { itens?: ItemNota[] }) {
  return {
    pedidoExterno: n.pedidoExterno,
    notaId: n.id,
    numeroNota: n.numeroInterno,
    status: n.status,
    statusLabel: STATUS_NOTA_LABEL[n.status],
    formaCobranca: n.formaCobranca,
    cobrancaGerada: temCobranca(n),
    pago: Boolean(n.pagoEm),
    pagoEm: n.pagoEm,
    nfNumero: n.nfNumero,
    faturadoEm: n.faturadoEm,
    pendencias: n.itens ? pendenciasCadastro(n, n.itens) : [],
  };
}
