import type { Venda } from "@prisma/client";
import { prisma } from "../prisma";
import { STATUS_LABEL } from "../status";
import { registrarEvento } from "../vendas";
import type { VendaInput } from "../venda-schema";

const USUARIO_CRM = "integracao-crm";

/** Usuario tecnico dono das pre-vendas que chegam do CRM (nao faz login). */
async function usuarioCrm() {
  return prisma.user.upsert({
    where: { username: USUARIO_CRM },
    update: {},
    create: { username: USUARIO_CRM, name: "CRM Comercial", role: "COMERCIAL", active: false, passwordHash: "!" },
  });
}

export async function criarPreVendaCrm(dados: VendaInput, vendedor: { usuario: string; nome: string }) {
  const user = await usuarioCrm();
  const venda = await prisma.venda.create({
    data: { ...dados, origem: "CRM", vendedorExterno: vendedor.usuario, vendedorExternoNome: vendedor.nome, createdById: user.id },
  });
  await registrarEvento(venda.id, "CRIADA", `Pre-venda cadastrada pelo CRM (vendedor ${vendedor.nome}).`, null);
  return venda;
}

export function resumoVenda(v: Venda) {
  return {
    id: v.id,
    numeroCaixa: v.numeroCaixa,
    dentistaNome: v.dentistaNome,
    pacienteNome: v.pacienteNome,
    pacienteCpf: v.pacienteCpf,
    valor: Number(v.valor),
    formaPagamento: v.formaPagamento,
    parcelasMax: v.parcelasMax,
    status: v.status,
    statusLabel: STATUS_LABEL[v.status],
    linkPagamento: v.linkPagamento,
    pixCopiaECola: v.pixCopiaECola,
    pagoEm: v.pagoEm?.toISOString() ?? null,
    nf: v.nfNumero ? { numero: v.nfNumero, serie: v.nfSerie, chave: v.nfChave } : null,
    vendedor: v.vendedorExternoNome ?? v.vendedorExterno,
    criadoEm: v.createdAt.toISOString(),
  };
}
