import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { baixarBoleto, baixarDanfe, protheusMode, type Boleto } from "./integrations/protheus";
import { onlyDigits } from "./validators";
import { STATUS_LABEL } from "./status";
import { STATUS_NOTA_LABEL } from "./notas";

/** Um documento fiscal encontrado na consulta: venda Direct Pay ou nota avulsa. */
export type DocumentoConsulta = {
  tipo: "DIRECTPAY" | "AVULSA";
  id: string;
  referencia: string;
  cliente: string;
  documento: string | null;
  dentista: string | null;
  paciente: string | null;
  numeroCaixa: string | null;
  valor: number;
  status: string;
  statusLabel: string;
  formaPagamento: string | null;
  linkPagamento: string | null;
  pixCopiaECola: string | null;
  pagoEm: string | null;
  nf: { numero: string; serie: string | null; chave: string | null } | null;
  boletos: Boleto[];
  temDanfe: boolean;
  vendedor: string | null;
  criadoEm: string;
};

const LIMITE = 100;

/**
 * Busca por CPF/CNPJ (do paciente, do dentista ou do cliente da nota), por nome
 * (paciente, dentista ou cliente), por numero da caixa ou numero da NF.
 */
export async function buscarDocumentos(termo: string): Promise<DocumentoConsulta[]> {
  const q = termo.trim();
  if (q.length < 3) return [];
  const digits = onlyDigits(q);
  const porDocumento = digits.length === 11 || digits.length === 14;

  const whereVenda: Prisma.VendaWhereInput = porDocumento
    ? { OR: [{ pacienteCpf: digits }, { dentistaDocumento: digits }] }
    : {
        OR: [
          { pacienteNome: { contains: q, mode: "insensitive" } },
          { dentistaNome: { contains: q, mode: "insensitive" } },
          { numeroCaixa: { equals: q, mode: "insensitive" } },
          { nfNumero: q },
        ],
      };
  const whereNota: Prisma.NotaAvulsaWhereInput = porDocumento
    ? { documento: digits }
    : { OR: [{ nome: { contains: q, mode: "insensitive" } }, { nfNumero: q }] };

  const [vendas, notas] = await Promise.all([
    prisma.venda.findMany({ where: whereVenda, orderBy: { createdAt: "desc" }, take: LIMITE, include: { createdBy: { select: { name: true } } } }),
    prisma.notaAvulsa.findMany({ where: whereNota, orderBy: { createdAt: "desc" }, take: LIMITE }),
  ]);

  const docs: DocumentoConsulta[] = [
    ...vendas.map((v) => ({
      tipo: "DIRECTPAY" as const,
      id: v.id,
      referencia: `Direct Pay · caixa ${v.numeroCaixa}`,
      cliente: v.pacienteNome,
      documento: v.pacienteCpf,
      dentista: v.dentistaNome,
      paciente: v.pacienteNome,
      numeroCaixa: v.numeroCaixa,
      valor: Number(v.valor),
      status: v.status,
      statusLabel: STATUS_LABEL[v.status],
      formaPagamento: v.formaPagamento,
      linkPagamento: v.status === "LINK_GERADO" ? v.linkPagamento : null,
      pixCopiaECola: v.status === "LINK_GERADO" ? v.pixCopiaECola : null,
      pagoEm: v.pagoEm?.toISOString() ?? null,
      nf: v.nfNumero ? { numero: v.nfNumero, serie: v.nfSerie, chave: v.nfChave } : null,
      boletos: [],
      temDanfe: v.status === "FATURADO",
      vendedor: v.origem === "CRM" ? v.vendedorExternoNome ?? v.vendedorExterno : v.createdBy.name,
      criadoEm: v.createdAt.toISOString(),
    })),
    ...notas.map((n) => ({
      tipo: "AVULSA" as const,
      id: n.id,
      referencia: `Nota avulsa nº ${n.numeroInterno}`,
      cliente: n.nome,
      documento: n.documento,
      dentista: null,
      paciente: null,
      numeroCaixa: null,
      valor: Number(n.valorTotal),
      status: n.status,
      statusLabel: STATUS_NOTA_LABEL[n.status],
      formaPagamento: n.formaCobranca === "PROTHEUS" ? n.condicaoPagamento : n.formaCobranca,
      linkPagamento: n.pagoEm || n.status === "CANCELADO" ? null : n.linkPagamento,
      pixCopiaECola: n.pagoEm || n.status === "CANCELADO" ? null : n.pixCopiaECola,
      pagoEm: n.pagoEm?.toISOString() ?? null,
      nf: n.nfNumero ? { numero: n.nfNumero, serie: n.nfSerie, chave: n.nfChave } : null,
      boletos: Array.isArray(n.boletos) ? (n.boletos as unknown as Boleto[]) : [],
      temDanfe: n.status === "FATURADO",
      vendedor: null,
      criadoEm: n.createdAt.toISOString(),
    })),
  ];
  return docs.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

/** PDF simples usado no modo de teste, no lugar do DANFE/boleto do Protheus. */
export function pdfTeste(linhas: string[]): Uint8Array {
  const esc = (t: string) => t.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/([\\()])/g, "\\$1");
  const texto = linhas.map((l, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 50 ${780 - i * 22} Td (${esc(l)}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

function pdf(body: BodyInit, nome: string) {
  return new Response(body, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}.pdf"` } });
}

/** DANFE (2a via) de uma venda Direct Pay ou nota avulsa ja faturada. */
export async function respostaDanfe(tipo: "venda" | "nota", id: string): Promise<Response> {
  const reg =
    tipo === "venda"
      ? await prisma.venda.findUnique({ where: { id }, select: { id: true, status: true, nfNumero: true, nfSerie: true, nfChave: true, pacienteNome: true } })
      : await prisma.notaAvulsa.findUnique({ where: { id }, select: { id: true, status: true, nfNumero: true, nfSerie: true, nfChave: true, nome: true } });
  if (!reg || reg.status !== "FATURADO") return new Response("DANFE indisponivel: a nota ainda nao foi emitida.", { status: 404 });
  const nomeArq = `danfe-${reg.nfNumero ?? reg.id}`;
  if (protheusMode() !== "api") {
    const cliente = "pacienteNome" in reg ? reg.pacienteNome : reg.nome;
    return pdf(pdfTeste(["DANFE - MODO DE TESTE", `NF-e ${reg.nfNumero ?? "-"} serie ${reg.nfSerie ?? "-"}`, `Chave: ${reg.nfChave ?? "-"}`, `Cliente: ${cliente}`, "Documento sem valor fiscal. O PDF real vem do Protheus."]) as BodyInit, nomeArq);
  }
  const res = await baixarDanfe(reg.id);
  if (!res.ok) return new Response("Protheus nao devolveu o DANFE.", { status: 502 });
  return pdf(res.body as BodyInit, nomeArq);
}

/** Boleto (2a via) de uma parcela de nota avulsa faturada. */
export async function respostaBoleto(notaId: string, parcela: string): Promise<Response> {
  const nota = await prisma.notaAvulsa.findUnique({ where: { id: notaId } });
  if (!nota || nota.status !== "FATURADO") return new Response("Boleto indisponivel.", { status: 404 });
  const boletos = Array.isArray(nota.boletos) ? (nota.boletos as unknown as Boleto[]) : [];
  const b = boletos.find((x) => x.parcela === parcela);
  if (!b) return new Response("Parcela nao encontrada.", { status: 404 });
  const nomeArq = `boleto-${nota.nfNumero ?? nota.numeroInterno}-${parcela}`;
  if (protheusMode() !== "api") {
    return pdf(pdfTeste(["BOLETO - MODO DE TESTE", `Cliente: ${nota.nome}`, `Parcela ${b.parcela} · vencimento ${b.vencimento}`, `Valor: R$ ${b.valor.toFixed(2)}`, `Linha digitavel: ${b.linhaDigitavel ?? "-"}`, "Sem valor de pagamento. O PDF real vem do Protheus/CNAB."]) as BodyInit, nomeArq);
  }
  const res = await baixarBoleto(nota.id, parcela);
  if (!res.ok) return new Response("Protheus nao devolveu o boleto.", { status: 502 });
  return pdf(res.body as BodyInit, nomeArq);
}
