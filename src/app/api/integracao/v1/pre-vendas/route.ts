import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { autorizarIntegracao } from "@/lib/integracao/auth";
import { DENTISTA_A_DEFINIR, criarPreVendaCrm, resumoVenda } from "@/lib/integracao/pre-vendas";
import { validarVenda } from "@/lib/venda-schema";

const vendedorSchema = z.object({ usuario: z.string().trim().min(1).max(100), nome: z.string().trim().min(1).max(200) });

/** Lista as pre-vendas do CRM; ?vendedor=usuario filtra as de um vendedor. */
export async function GET(req: Request) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  const vendedor = new URL(req.url).searchParams.get("vendedor")?.trim();
  const vendas = await prisma.venda.findMany({
    where: { origem: "CRM", ...(vendedor ? { vendedorExterno: vendedor } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return Response.json({ preVendas: vendas.map(resumoVenda) });
}

/** Cria uma pre-venda vinda do CRM. Corpo: dados da venda + { vendedor: { usuario, nome } }. */
export async function POST(req: Request) {
  const negado = autorizarIntegracao(req);
  if (negado) return negado;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ mensagem: "JSON invalido." }, { status: 400 });
  }
  const vend = vendedorSchema.safeParse(body.vendedor);
  if (!vend.success) return Response.json({ mensagem: "Informe o vendedor (usuario e nome)." }, { status: 400 });
  // Dentista é opcional vindo do CRM: fica "A definir" até o vendedor vincular.
  if (typeof body.dentistaNome !== "string" || !body.dentistaNome.trim()) body.dentistaNome = DENTISTA_A_DEFINIR;
  const r = validarVenda(body);
  if (r.erro) return Response.json({ mensagem: r.erro }, { status: 422 });
  const venda = await criarPreVendaCrm(r.data!, vend.data);
  return Response.json({ preVenda: resumoVenda(venda) }, { status: 201 });
}
