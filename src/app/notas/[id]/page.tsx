import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelarNotaAction, consultarNotaAction, emitirNotaAction, gerarCobrancaNotaAction, marcarNotaPagaAction, simularPagamentoNotaAction, verificarPixNotaAction } from "@/app/actions/notas";
import { pixMode } from "@/lib/integrations/pix";
import { lerOperadora, operadoraManual, rotuloCartao } from "@/lib/operadoras";
import { OperadoraCampos } from "@/components/OperadoraCampos";
import { CopyButton } from "@/components/CopyButton";
import { NotaBadge } from "@/components/NotaBadge";
import { Flash, Topbar } from "@/components/Topbar";
import { requireSession } from "@/lib/auth";
import type { Boleto } from "@/lib/integrations/protheus";
import { protheusMode } from "@/lib/integrations/protheus";
import { aguardandoPagamento, condicoes, FORMA_COBRANCA_LABEL, operacoes, pendenciasCadastro, podeEditarNota, temCobranca } from "@/lib/notas";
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
  const pendencias = podeEditarNota(s) ? pendenciasCadastro(nota, nota.itens) : [];

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={flash.ok} erro={flash.erro} />
        {pendencias.length ? (
          <div className="ea-card dp-section" style={{ borderLeft: "4px solid #d97706", marginBottom: 18 }}>
            <strong>Complete o cadastro antes de cobrar ou emitir.</strong>
            <p className="dp-muted" style={{ margin: "6px 0 10px" }}>Falta: {pendencias.join(", ")}.</p>
            {!temCobranca(nota) && !nota.pagoEm ? <Link className="ea-link-button" href={`/notas/${id}/editar`}>Completar cadastro</Link> : null}
          </div>
        ) : null}
        <section className="dp-head">
          <div>
            <h2 style={{ color: "var(--ea-blue-900)" }}>Nota #{nota.numeroInterno} · {nota.nome}</h2>
            <p className="dp-muted">{nota.origem === "CRM2" ? <>Pedido do CRM 2.0 · vendedor {nota.vendedorExternoNome} · recebido em {dt(nota.createdAt)}</> : <>Criada por {nota.createdBy.name} em {dt(nota.createdAt)}</>}</p>
          </div>
          <div className="dp-actions">
            <NotaBadge status={s} />
            {podeEditarNota(s) && !temCobranca(nota) && !nota.pagoEm ? <Link className="ea-link-button ea-link-secondary" href={`/notas/${id}/editar`}>Editar</Link> : null}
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
                <dt>Pagamento</dt><dd>{nota.formaCobranca === "PROTHEUS" ? cond : `${nota.formaCobranca === "CARTAO" ? rotuloCartao(nota.operadoraCartao, nota.parcelasMax) : FORMA_COBRANCA_LABEL[nota.formaCobranca]} · NF ${nota.emitirQuando === "PAGAMENTO" ? "depois do pagamento" : "na hora"}`}</dd>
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

            {nota.formaCobranca !== "PROTHEUS" && s !== "CANCELADO" ? (
              <section className="ea-card dp-section">
                <h3>Cobranca · {FORMA_COBRANCA_LABEL[nota.formaCobranca]}{pixMode() === "mock" && nota.formaCobranca === "PIX" ? " · modo teste" : ""}</h3>
                {nota.pixCopiaECola ? (
                  <>
                    <span className="dp-muted">Pix copia e cola (valido ate {dt(nota.pagamentoExpiraEm)})</span>
                    <div className="dp-code">{nota.pixCopiaECola}</div>
                    <CopyButton text={nota.pixCopiaECola} />
                  </>
                ) : null}
                {nota.linkPagamento ? (
                  <>
                    <span className="dp-muted">Link de pagamento para enviar ao cliente</span>
                    <div className="dp-code">{nota.linkPagamento}</div>
                    <CopyButton text={nota.linkPagamento} />
                  </>
                ) : null}
                {nota.pagoEm ? <p className="dp-alert dp-alert-ok">Pago em {dt(nota.pagoEm)} · {formatBRL(nota.valorPago)}</p> : null}
                {aguardandoPagamento(nota) && temCobranca(nota) ? <p className="dp-alert dp-alert-warn">A NF-e sera emitida sozinha quando o pagamento for confirmado.</p> : null}

                {!temCobranca(nota) && !nota.pagoEm ? (
                  <form action={gerarCobrancaNotaAction.bind(null, id)} className="dp-actions">
                    {nota.formaCobranca === "CARTAO" ? (
                      <OperadoraCampos
                        padrao={lerOperadora(nota.operadoraCartao, nota.parcelasMax)}
                        manual={{ REDE: operadoraManual("REDE"), SAUDE_SERVICE: operadoraManual("SAUDE_SERVICE") }}
                      />
                    ) : null}
                    <button className="ea-button ea-button-primary" type="submit">{nota.formaCobranca === "PIX" ? "Gerar Pix" : "Registrar link do cartao"}</button>
                  </form>
                ) : null}

                {temCobranca(nota) && !nota.pagoEm ? (
                  <div className="dp-actions" style={{ flexWrap: "wrap" }}>
                    {nota.formaCobranca === "PIX" ? (
                      <form action={verificarPixNotaAction.bind(null, id)}><button className="ea-button ea-button-secondary" type="submit">Verificar Pix no banco</button></form>
                    ) : null}
                    {pixMode() === "mock" && nota.formaCobranca === "PIX" ? (
                      <form action={simularPagamentoNotaAction.bind(null, id)}><button className="ea-button ea-button-secondary" type="submit">Simular pagamento (teste)</button></form>
                    ) : null}
                    <details>
                      <summary className="dp-muted" style={{ cursor: "pointer" }}>Confirmar pagamento manualmente</summary>
                      <form action={marcarNotaPagaAction.bind(null, id)} className="dp-actions" style={{ marginTop: 10 }}>
                        <input className="ea-field" name="valorPago" placeholder={`Valor (${formatBRL(nota.valorTotal)})`} inputMode="decimal" />
                        <input className="ea-field" name="pagoEm" type="date" />
                        <button className="ea-button ea-button-primary" type="submit">Confirmar</button>
                      </form>
                    </details>
                  </div>
                ) : null}
              </section>
            ) : null}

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
                {podeEditarNota(s) && aguardandoPagamento(nota) ? <span className="dp-muted">Aguardando o pagamento para emitir.</span> : null}
                {podeEditarNota(s) && !aguardandoPagamento(nota) ? (
                  <form action={emitirNotaAction.bind(null, id)}>
                    <button className="ea-button ea-button-primary" type="submit">{s === "ERRO_FATURAMENTO" ? "Tentar emitir de novo" : "Emitir NF-e"}</button>
                  </form>
                ) : null}
                {s === "FATURANDO" ? (
                  <form action={consultarNotaAction.bind(null, id)}>
                    <button className="ea-button ea-button-secondary" type="submit">Atualizar status</button>
                  </form>
                ) : null}
                {s === "FATURADO" ? (
                  <a className="ea-link-button ea-link-secondary" href={`/api/notas/${id}/danfe`} target="_blank">Baixar DANFE (2ª via)</a>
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
                          <a className="ea-link-button ea-link-secondary" href={`/api/notas/${id}/boleto/${encodeURIComponent(b.parcela)}`} target="_blank">PDF (2ª via)</a>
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
