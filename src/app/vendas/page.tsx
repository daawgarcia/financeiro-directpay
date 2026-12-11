import Link from "next/link";
import type { Prisma, StatusVenda } from "@prisma/client";
import { Flash, Topbar } from "@/components/Topbar";
import { StatusBadge } from "@/components/StatusBadge";
import { isFinanceiro, requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { STATUS_LABEL } from "@/lib/status";
import { formatBRL, onlyDigits } from "@/lib/validators";

type Search = Promise<{ status?: string; q?: string; ok?: string; erro?: string }>;

export default async function VendasPage({ searchParams }: { searchParams: Search }) {
  const session = await requireSession();
  const params = await searchParams;
  const financeiro = isFinanceiro(session.role);

  const where: Prisma.VendaWhereInput = {};
  if (!financeiro) where.createdById = session.userId;
  if (params.status && params.status in STATUS_LABEL) where.status = params.status as StatusVenda;
  const q = params.q?.trim();
  if (q) {
    const digits = onlyDigits(q);
    where.OR = [
      { pacienteNome: { contains: q, mode: "insensitive" } },
      { dentistaNome: { contains: q, mode: "insensitive" } },
      { numeroCaixa: { contains: q, mode: "insensitive" } },
      ...(digits.length >= 3 ? [{ pacienteCpf: { contains: digits } }] : []),
      { nfNumero: { contains: q } },
    ];
  }

  const [vendas, contagem] = await Promise.all([
    prisma.venda.findMany({ where, orderBy: { createdAt: "desc" }, take: 200, include: { createdBy: { select: { name: true } } } }),
    prisma.venda.groupBy({ by: ["status"], where: financeiro ? {} : { createdById: session.userId }, _count: true }),
  ]);
  const porStatus = Object.fromEntries(contagem.map((c) => [c.status, c._count])) as Partial<Record<StatusVenda, number>>;

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={params.ok} erro={params.erro} />
        {financeiro ? (
          <section className="dp-grid">
            {(["PRE_VENDA", "LINK_GERADO", "PAGO", "ERRO_FATURAMENTO"] as StatusVenda[]).map((s) => (
              <Link key={s} href={`/vendas?status=${s}`} className="ea-card dp-section">
                <span className="dp-muted">{STATUS_LABEL[s]}</span>
                <strong style={{ fontSize: "1.8rem", color: "var(--ea-blue-900)" }}>{porStatus[s] ?? 0}</strong>
              </Link>
            ))}
          </section>
        ) : null}

        <section className="ea-card dp-section">
          <div className="dp-head">
            <h2>{financeiro ? "Vendas Direct Pay" : "Minhas pre-vendas"}</h2>
            <Link href="/vendas/nova" className="ea-link-button ea-link-primary">Nova pre-venda</Link>
          </div>
          <form className="dp-filters">
            <input className="ea-field" name="q" placeholder="Paciente, dentista, caixa, CPF ou NF" defaultValue={q} />
            <select className="ea-field" name="status" defaultValue={params.status ?? ""}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="ea-button ea-button-secondary" type="submit">Filtrar</button>
          </form>

          {vendas.length === 0 ? (
            <p className="dp-muted">Nenhuma venda encontrada.</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="dp-table">
                <thead>
                  <tr>
                    <th>Caixa</th><th>Paciente</th><th>Dentista</th><th>Valor</th><th>Forma</th><th>Status</th><th>NF</th>
                    {financeiro ? <th>Vendedor</th> : null}<th>Criada</th>
                  </tr>
                </thead>
                <tbody>
                  {vendas.map((v) => (
                    <tr key={v.id}>
                      <td><Link href={`/vendas/${v.id}`}><strong>{v.numeroCaixa}</strong></Link></td>
                      <td><Link href={`/vendas/${v.id}`}>{v.pacienteNome}</Link></td>
                      <td>{v.dentistaNome}</td>
                      <td>{formatBRL(v.valor)}</td>
                      <td>{v.formaPagamento === "PIX" ? "Pix" : `Cartao ate ${v.parcelasMax}x`}</td>
                      <td><StatusBadge status={v.status} /></td>
                      <td>{v.nfNumero ?? "-"}</td>
                      {financeiro ? <td>{v.origem === "CRM" ? `${v.vendedorExternoNome ?? v.vendedorExterno} · CRM` : v.createdBy.name}</td> : null}
                      <td>{v.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
