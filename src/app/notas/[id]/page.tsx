import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelarNotaAction, consultarNotaAction, emitirNotaAction } from "@/app/actions/notas";
import { CopyButton } from "@/components/CopyButton";
import { NotaBadge } from "@/components/NotaBadge";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import type { Boleto } from "@/lib/integrations/protheus";
import { protheusMode } from "@/lib/integrations/protheus";
import { condicoes, operacoes, podeEditarNota } from "@/lib/notas";
import { prisma } from "@/lib/prisma";
import { formatBRL, formatDocumento } from "@/lib/validators";

const dt = (d?: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-");

export default async function NotaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const session = await requireSession(["ADMIN", "FINANCEIRO"]);
  const { id } = await params;
  const flash = await searchParams;
  const nota = await prisma.notaAvulsa.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      itens: { orderBy: { ordem: "asc" } },
      eventos: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!nota) notFound();
  const op = operacoes().find((o) => o.codigo === nota.operacao)?.nome ?? nota.operacao;
  const cond = condicoes().find((c) => c.codigo === nota.condicaoPagamento)?.nome ?? nota.condicaoPagamento ?? "Padrao da operacao";
  const boletos = (Array.isArray(nota.boletos) ? nota.boletos : []) as unknown as Boleto[];
  const s = nota.status;

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={flash.ok} erro={flash.erro} />
        <section className="dp-head">
          <div>
            <h2 style={{ color: "var(--ea-blue-900)" }}>Nota #{nota.numeroInterno} · {nota.nome}</h2>
            <p className="dp-muted">Criada por {nota.createdBy.name} em {dt(nota.createdAt)}</p>
          </div>
          <div className="dp-actions">
            <NotaBadge status={s} />
            {podeEditarNota(s) ? <Link className="ea-link-button ea-link-secondary" href={`/notas/${id}/editar`}>Editar</Link> : null}
          </div>
        </section>

        <div className="dp-grid-2">
          <div style={{ display: "grid", gap: 18 }}>
            <section className="ea-card dp-section">
              <h3>Cliente e operacao</h3>
              <dl className="dp-dl">
                <dt>{nota.tipoPessoa === "F" ? "CPF" : "CNPJ"}</dt><dd>{formatDocumento(nota.documento)}</dd>
                {nota.inscricaoEstadual ? <><dt>IE</dt><dd>{nota.inscricaoEstadual}</dd></> : null}
                <dt>Endereco</dt><dd>{[nota.logradouro, nota.numero, nota.complemento, nota.bairro, `${nota.cidade}/${nota.uf}`, nota.cep].filter(Boolean).join(", ")}</dd>
                <dt>E-mail</dt><dd>{nota.email ?? "-"}</dd>
                <dt>Operacao</dt><dd>{op}</dd>
                <dt>Pagamento</dt><dd>{cond}</dd>
                <dt>Observacoes</dt><dd>{nota.observacoes ?? "-"}</dd>
              </dl>
            </section>

            <section className="ea-card dp-section">
              <h3>Itens</h3>
              <table className="dp-table">
                <thead><tr><th>Produto</th><th>Descricao</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr></thead>
                <tbody>
                  {nota.itens.map((i) => (
                    <tr key={i.id}>
                      <td>{i.produto}</td><td>{i.descricao ?? "-"}</td><td>{Number(i.quantidade).toLocaleString("pt-BR")}</td>
                      <td>{formatBRL(i.valorUnitario)}</td><td>{formatBRL(Number(i.quantidade) * Number(i.valorUnitario))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <strong style={{ textAlign: "right", color: "var(--ea-blue-900)" }}>Total {formatBRL(nota.valorTotal)}</strong>
            </section>

            <section className="ea-card dp-section">
              <h3>NF-e (Protheus{protheusMode() === "mock" ? " · modo teste" : ""})</h3>
              <dl className="dp-dl">
                <dt>Cliente</dt><dd>{nota.protheusCliente ? `${nota.protheusCliente}/${nota.protheusLoja ?? ""}` : "-"}</dd>
                <dt>Pedido</dt><dd>{nota.protheusPedido ?? "-"}</dd>
                <dt>NF-e</dt><dd>{nota.nfNumero ? `${nota.nfNumero} serie ${nota.nfSerie ?? "-"}` : "-"}</dd>
                <dt>Chave</dt><dd>{nota.nfChave ?? "-"}</dd>
                <dt>Status</dt><dd>{nota.nfStatus ?? "-"}</dd>
                {nota.nfMensagem ? <><dt>Mensagem</dt><dd>{nota.nfMensagem}</dd></> : null}
              </dl>
              <div className="dp-actions">
                {podeEditarNota(s) ? (
                  <form action={emitirNotaAction.bind(null, id)}>
                    <button className="ea-button ea-button-primary" type="submit">{s === "ERRO_FATURAMENTO" ? "Tentar emitir de novo" : "Emitir NF-e"}</button>
                  </form>
                ) : null}
                {s === "FATURANDO" ? (
                  <form action={consultarNotaAction.bind(null, id)}>
                    <button className="ea-button ea-button-secondary" type="submit">Atualizar status</button>
                  </form>
                ) : null}
                {s === "FATURADO" && protheusMode() === "api" ? (
                  <a className="ea-link-button ea-link-secondary" href={`/api/notas/${id}/danfe`} target="_blank">Baixar DANFE</a>
                ) : null}
              </div>
            </section>

            {boletos.length ? (
              <section className="ea-card dp-section">
                <h3>Boletos</h3>
                <p className="dp-muted">Gerados pelo Protheus e enviados ao banco por CNAB. O boleto so pode ser pago depois que o banco registrar o arquivo de remessa.</p>
                <table className="dp-table">
                  <thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Linha digitavel</th><th></th></tr></thead>
                  <tbody>
                    {boletos.map((b) => (
                      <tr key={b.parcela}>
                        <td>{b.parcela}</td>
                        <td>{new Date(`${b.vencimento}T12:00:00`).toLocaleDateString("pt-BR")}</td>
                        <td>{formatBRL(b.valor)}</td>
                        <td><span className="dp-code" style={{ display: "block" }}>{b.linhaDigitavel ?? "-"}</span></td>
                        <td className="dp-actions">
                          {b.linhaDigitavel ? <CopyButton text={b.linhaDigitavel} /> : null}
                          {protheusMode() === "api" ? (
                            <a className="ea-link-button ea-link-secondary" href={`/api/notas/${id}/boleto/${encodeURIComponent(b.parcela)}`} target="_blank">PDF</a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}

            {podeEditarNota(s) ? (
              <section className="ea-card dp-section">
                <details>
                  <summary className="dp-muted" style={{ cursor: "pointer" }}>Cancelar nota</summary>
                  <form action={cancelarNotaAction.bind(null, id)} className="dp-actions" style={{ marginTop: 10 }}>
                    <input className="ea-field" name="motivo" placeholder="Motivo" required style={{ flex: 1 }} />
                    <button className="ea-button dp-button-danger" type="submit">Cancelar</button>
                  </form>
                </details>
              </section>
            ) : null}
          </div>

          <section className="ea-card dp-section">
            <h3>Historico</h3>
            <ul className="dp-timeline">
              {nota.eventos.map((e) => (
                <li key={e.id}><time>{dt(e.createdAt)}{e.user ? ` · ${e.user.name}` : ""}</time>{e.mensagem}</li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
