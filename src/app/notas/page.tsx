import Link from "next/link";
import type { Prisma, StatusNota } from "@prisma/client";
import { NotaBadge } from "@/components/NotaBadge";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import { STATUS_NOTA_LABEL, operacoes } from "@/lib/notas";
import { prisma } from "@/lib/prisma";
import { formatBRL, formatDocumento, onlyDigits } from "@/lib/validators";

export default async function NotasPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; ok?: string; erro?: string }> }) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  const p = await searchParams;
  const where: Prisma.NotaAvulsaWhereInput = {};
  if (p.status && p.status in STATUS_NOTA_LABEL) where.status = p.status as StatusNota;
  const q = p.q?.trim();
  if (q) {
    const d = onlyDigits(q);
    where.OR = [
      { nome: { contains: q, mode: "insensitive" } },
      ...(d.length >= 3 ? [{ documento: { contains: d } }] : []),
      { nfNumero: { contains: q } },
    ];
  }
  const notas = await prisma.notaAvulsa.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 });
  const ops = Object.fromEntries(operacoes().map((o) => [o.codigo, o.nome]));

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={p.ok} erro={p.erro} />
        <section className="ea-card dp-section">
          <div className="dp-head">
            <h2>Notas fiscais</h2>
            <Link href="/notas/nova" className="ea-link-button ea-link-primary">Nova nota fiscal</Link>
          </div>
          <form className="dp-filters">
            <input className="ea-field" name="q" placeholder="Cliente, CPF/CNPJ ou numero da NF" defaultValue={q} />
            <select className="ea-field" name="status" defaultValue={p.status ?? ""}>
              <option value="">Todos os status</option>
              {Object.entries(STATUS_NOTA_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="ea-button ea-button-secondary" type="submit">Filtrar</button>
          </form>
          {notas.length === 0 ? <p className="dp-muted">Nenhuma nota ainda.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="dp-table">
                <thead><tr><th>#</th><th>Cliente</th><th>CPF/CNPJ</th><th>Operacao</th><th>Total</th><th>Status</th><th>NF-e</th><th>Criada</th></tr></thead>
                <tbody>
                  {notas.map((n) => (
                    <tr key={n.id}>
                      <td><Link href={`/notas/${n.id}`}><strong>{n.numeroInterno}</strong></Link></td>
                      <td><Link href={`/notas/${n.id}`}>{n.nome}</Link>{n.origem === "CRM2" ? <div className="dp-muted" style={{ fontSize: 12 }}>Pedido do CRM 2.0 · {n.vendedorExternoNome}</div> : null}</td>
                      <td>{formatDocumento(n.documento)}</td>
                      <td>{ops[n.operacao] ?? n.operacao}</td>
                      <td>{formatBRL(n.valorTotal)}</td>
                      <td><NotaBadge status={n.status} /></td>
                      <td>{n.nfNumero ?? "-"}</td>
                      <td>{n.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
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
