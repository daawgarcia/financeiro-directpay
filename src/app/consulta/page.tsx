import Link from "next/link";
import { Topbar } from "@/components/Topbar";
import { CopyButton } from "@/components/CopyButton";
import { requireSession, isFinanceiro } from "@/lib/auth";
import { buscarDocumentos } from "@/lib/documentos";
import { formatBRL, formatDocumento } from "@/lib/validators";

type Search = Promise<{ q?: string }>;

const TOM: Record<string, string> = {
  FATURADO: "done", PAGO: "success", LINK_GERADO: "info", FATURANDO: "info",
  ERRO_FATURAMENTO: "danger", CANCELADO: "muted", PRE_VENDA: "neutral", RASCUNHO: "neutral",
};

export default async function ConsultaPage({ searchParams }: { searchParams: Search }) {
  const session = await requireSession();
  const { q = "" } = await searchParams;
  const termo = q.trim();
  const docs = termo.length >= 3 ? await buscarDocumentos(termo) : [];
  const financeiro = isFinanceiro(session.role);

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <section className="ea-card dp-section">
          <div className="dp-head">
            <div>
              <h2>Consultar NF-e e boletos</h2>
              <p className="dp-muted">Busque por CPF/CNPJ (paciente, dentista ou cliente), nome, nº da caixa ou nº da NF. Daqui sai a 2ª via.</p>
            </div>
          </div>
          <form className="dp-filters">
            <input className="ea-field" name="q" placeholder="CPF, CNPJ, nome, caixa ou NF" defaultValue={termo} autoFocus />
            <button className="ea-button ea-button-primary" type="submit">Buscar</button>
          </form>
          {termo && termo.length < 3 ? <p className="dp-muted">Digite ao menos 3 caracteres.</p> : null}
          {termo.length >= 3 && docs.length === 0 ? <p className="dp-muted">Nada encontrado para “{termo}”.</p> : null}
        </section>

        {docs.map((d) => {
          const href = d.tipo === "DIRECTPAY" ? `/vendas/${d.id}` : `/notas/${d.id}`;
          const podeAbrir = d.tipo === "DIRECTPAY" || financeiro;
          return (
            <section key={`${d.tipo}-${d.id}`} className="ea-card dp-section">
              <div className="dp-head">
                <div>
                  <h3 style={{ margin: 0 }}>{podeAbrir ? <Link href={href}>{d.referencia}</Link> : d.referencia}</h3>
                  <p className="dp-muted">
                    {d.cliente}{d.documento ? ` · ${formatDocumento(d.documento)}` : ""}
                    {d.dentista ? ` · Dentista: ${d.dentista}` : ""}
                    {d.vendedor ? ` · Vendedor: ${d.vendedor}` : ""}
                  </p>
                </div>
                <div className="dp-actions">
                  <strong>{formatBRL(d.valor)}</strong>
                  <span className={`dp-badge dp-badge-${TOM[d.status] ?? "neutral"}`}>{d.statusLabel}</span>
                </div>
              </div>

              <div className="dp-actions" style={{ flexWrap: "wrap" }}>
                {d.nf ? <span>NF-e <strong>{d.nf.numero}</strong>{d.nf.serie ? `/${d.nf.serie}` : ""}</span> : <span className="dp-muted">NF-e ainda nao emitida</span>}
                {d.temDanfe ? (
                  <a className="ea-link-button ea-link-secondary" target="_blank" href={d.tipo === "DIRECTPAY" ? `/api/vendas/${d.id}/danfe` : `/api/notas/${d.id}/danfe`}>DANFE (2ª via)</a>
                ) : null}
                {d.pagoEm ? <span className="dp-badge dp-badge-success">Pago em {new Date(d.pagoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span> : null}
              {d.linkPagamento ? <CopyButton text={d.linkPagamento} label="Copiar link de pagamento" /> : null}
                {d.pixCopiaECola ? <CopyButton text={d.pixCopiaECola} label="Copiar Pix" /> : null}
              </div>

              {d.boletos.length ? (
                <table className="dp-table">
                  <thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Linha digitavel</th><th></th></tr></thead>
                  <tbody>
                    {d.boletos.map((b) => (
                      <tr key={b.parcela}>
                        <td>{b.parcela}</td>
                        <td>{new Date(`${b.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}</td>
                        <td>{formatBRL(b.valor)}</td>
                        <td><span className="dp-code" style={{ display: "block" }}>{b.linhaDigitavel ?? "-"}</span></td>
                        <td className="dp-actions">
                          {b.linhaDigitavel ? <CopyButton text={b.linhaDigitavel} /> : null}
                          <a className="ea-link-button ea-link-secondary" target="_blank" href={`/api/notas/${d.id}/boleto/${encodeURIComponent(b.parcela)}`}>Boleto (2ª via)</a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </section>
          );
        })}
      </main>
    </div>
  );
}
