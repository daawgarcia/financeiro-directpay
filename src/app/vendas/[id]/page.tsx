import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  cancelarAction,
  consultarNfAction,
  faturarAction,
  gerarLinkAction,
  marcarPagoAction,
  simularPagamentoAction,
  verificarPixAction,
} from "@/app/actions/vendas";
import { CopyButton } from "@/components/CopyButton";
import { StatusBadge } from "@/components/StatusBadge";
import { Flash, Topbar } from "@/components/Topbar";
import { isFinanceiro, requireSession } from "@/lib/auth";
import { pixMode } from "@/lib/integrations/pix";
import { protheusMode } from "@/lib/integrations/protheus";
import { prisma } from "@/lib/prisma";
import { podeEditarDados } from "@/lib/status";
import { formatBRL, formatCpf, formatDocumento, pendenciasNf } from "@/lib/validators";
import { lerOperadora, operadoraManual, rotuloCartao } from "@/lib/operadoras";
import { OperadoraCampos } from "@/components/OperadoraCampos";

const dt = (d?: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-");

export default async function VendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; erro?: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;
  const flash = await searchParams;
  const venda = await prisma.venda.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      eventos: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!venda) notFound();
  const financeiro = isFinanceiro(session.role);
  if (!financeiro && venda.createdById !== session.userId) redirect("/vendas");

  const faltandoNf = pendenciasNf(venda);
  const podeEditar = podeEditarDados(venda.status) && (financeiro || venda.status === "PRE_VENDA" || venda.status === "LINK_GERADO");
  const s = venda.status;

  const endereco = [venda.logradouro, venda.numero, venda.complemento, venda.bairro, venda.cidade && `${venda.cidade}/${venda.uf ?? ""}`, venda.cep]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="ea-shell">
      <Topbar session={session} />
      <main className="dp-main">
        <Flash ok={flash.ok} erro={flash.erro} />
        <section className="dp-head">
          <div>
            <h2 style={{ color: "var(--ea-blue-900)" }}>Caixa {venda.numeroCaixa} · {venda.pacienteNome}</h2>
            <p className="dp-muted">Cadastrada por {venda.origem === "CRM" ? `${venda.vendedorExternoNome ?? venda.vendedorExterno} (pelo CRM)` : venda.createdBy.name} em {dt(venda.createdAt)}</p>
          </div>
          <div className="dp-actions">
            <StatusBadge status={s} />
            {podeEditar ? <Link className="ea-link-button ea-link-secondary" href={`/vendas/${id}/editar`}>Editar dados</Link> : null}
          </div>
        </section>

        <div className="dp-grid-2">
          <div style={{ display: "grid", gap: 18 }}>
            <section className="ea-card dp-section">
              <h3>Dados</h3>
              <dl className="dp-dl">
                <dt>Dentista</dt><dd>{venda.dentistaNome}{venda.dentistaCro ? ` (CRO ${venda.dentistaCro})` : ""}{venda.dentistaDocumento ? ` · ${formatDocumento(venda.dentistaDocumento)}` : ""}</dd>
                <dt>Valor</dt><dd>{formatBRL(venda.valor)}</dd>
                <dt>Forma</dt><dd>{venda.formaPagamento === "PIX" ? "Pix (Caixa)" : rotuloCartao(venda.operadoraCartao, venda.parcelasMax)}</dd>
                <dt>CPF</dt><dd>{venda.pacienteCpf ? formatCpf(venda.pacienteCpf) : "-"}</dd>
                <dt>E-mail</dt><dd>{venda.pacienteEmail ?? "-"}</dd>
                <dt>Telefone</dt><dd>{venda.pacienteTelefone ?? "-"}</dd>
                <dt>Endereco</dt><dd>{endereco || "-"}</dd>
                <dt>Observacoes</dt><dd>{venda.observacoes ?? "-"}</dd>
              </dl>
              {faltandoNf.length && s !== "CANCELADO" ? (
                <p className="dp-alert dp-alert-warn">Para emitir a NF-e ainda falta: {faltandoNf.join(", ")}.</p>
              ) : null}
            </section>

            <section className="ea-card dp-section">
              <h3>Pagamento</h3>
              {venda.linkPagamento ? (
                <>
                  <span className="dp-muted">Link para enviar ao paciente</span>
                  <div className="dp-code">{venda.linkPagamento}</div>
                  <CopyButton text={venda.linkPagamento} />
                </>
              ) : null}
              {venda.pixCopiaECola ? (
                <>
                  <span className="dp-muted">Pix copia e cola (valido ate {dt(venda.pagamentoExpiraEm)})</span>
                  <div className="dp-code">{venda.pixCopiaECola}</div>
                  <CopyButton text={venda.pixCopiaECola} />
                </>
              ) : null}
              {!venda.linkPagamento && !venda.pixCopiaECola ? <p className="dp-muted">Nenhum link gerado ainda.</p> : null}
              {venda.pagoEm ? <p className="dp-alert dp-alert-ok">Pago em {dt(venda.pagoEm)} · {formatBRL(venda.valorPago)}</p> : null}

              {financeiro && (s === "PRE_VENDA" || s === "LINK_GERADO") ? (
                <form action={gerarLinkAction.bind(null, id)} className="dp-actions">
                  {venda.formaPagamento === "CARTAO" ? (
                    <OperadoraCampos
                      padrao={lerOperadora(venda.operadoraCartao, venda.parcelasMax)}
                      manual={{ REDE: operadoraManual("REDE"), SAUDE_SERVICE: operadoraManual("SAUDE_SERVICE") }}
                    />
                  ) : null}
                  <button className="ea-button ea-button-primary" type="submit">
                    {s === "LINK_GERADO" ? "Gerar novo link" : venda.formaPagamento === "PIX" ? "Gerar Pix" : "Gerar link de cartao"}
                  </button>
                </form>
              ) : null}

              {financeiro && (s === "PRE_VENDA" || s === "LINK_GERADO") ? (
                <details>
                  <summary className="dp-muted" style={{ cursor: "pointer" }}>Confirmar pagamento manualmente</summary>
                  <form action={marcarPagoAction.bind(null, id)} className="dp-actions" style={{ marginTop: 10 }}>
                    <label className="dp-label">Valor recebido
                      <input className="ea-field" name="valorPago" inputMode="decimal" placeholder={Number(venda.valor).toFixed(2).replace(".", ",")} />
                    </label>
                    <label className="dp-label">Data
                      <input className="ea-field" name="pagoEm" type="date" />
                    </label>
                    <button className="ea-button ea-button-secondary" type="submit">Marcar como pago</button>
                  </form>
                </details>
              ) : null}

              {financeiro && s === "LINK_GERADO" && venda.formaPagamento === "PIX" ? (
                <div className="dp-actions">
                  <form action={verificarPixAction.bind(null, id)}>
                    <button className="ea-button ea-button-secondary" type="submit">Consultar Pix no banco</button>
                  </form>
                  {pixMode() === "mock" ? (
                    <form action={simularPagamentoAction.bind(null, id)}>
                      <button className="ea-button ea-button-secondary" type="submit">Simular pagamento (teste)</button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </section>

            <section className="ea-card dp-section">
              <h3>Nota fiscal (Protheus{protheusMode() === "mock" ? " · modo teste" : ""})</h3>
              <dl className="dp-dl">
                <dt>Cliente</dt><dd>{venda.protheusCliente ? `${venda.protheusCliente}/${venda.protheusLoja ?? ""}` : "-"}</dd>
                <dt>Pedido</dt><dd>{venda.protheusPedido ?? "-"}</dd>
                <dt>NF-e</dt><dd>{venda.nfNumero ? `${venda.nfNumero} serie ${venda.nfSerie ?? "-"}` : "-"}</dd>
                <dt>Chave</dt><dd>{venda.nfChave ?? "-"}</dd>
                <dt>Status</dt><dd>{venda.nfStatus ?? "-"}</dd>
                {venda.nfMensagem ? <><dt>Mensagem</dt><dd>{venda.nfMensagem}</dd></> : null}
              </dl>
              <div className="dp-actions">
                {financeiro && (s === "PAGO" || s === "ERRO_FATURAMENTO") ? (
                  <form action={faturarAction.bind(null, id)}>
                    <button className="ea-button ea-button-primary" type="submit" disabled={faltandoNf.length > 0}>
                      {s === "ERRO_FATURAMENTO" ? "Tentar faturar de novo" : "Faturar e emitir NF-e"}
                    </button>
                  </form>
                ) : null}
                {financeiro && s === "FATURANDO" ? (
                  <form action={consultarNfAction.bind(null, id)}>
                    <button className="ea-button ea-button-secondary" type="submit">Atualizar status da NF-e</button>
                  </form>
                ) : null}
                {s === "FATURADO" ? (
                  <a className="ea-link-button ea-link-secondary" href={`/api/vendas/${id}/danfe`} target="_blank">Baixar DANFE (2ª via)</a>
                ) : null}
              </div>
            </section>

            {financeiro && ["PRE_VENDA", "LINK_GERADO", "PAGO", "ERRO_FATURAMENTO"].includes(s) ? (
              <section className="ea-card dp-section">
                <details>
                  <summary className="dp-muted" style={{ cursor: "pointer" }}>Cancelar venda</summary>
                  {s === "PAGO" || s === "ERRO_FATURAMENTO" ? (
                    <p className="dp-alert dp-alert-warn" style={{ marginTop: 10 }}>O pagamento ja entrou. Cancelar aqui nao estorna: faca o estorno no portal antes.</p>
                  ) : null}
                  <form action={cancelarAction.bind(null, id)} className="dp-actions" style={{ marginTop: 10 }}>
                    <input className="ea-field" name="motivo" placeholder="Motivo" required style={{ flex: 1 }} />
                    <button className="ea-button dp-button-danger" type="submit">Cancelar venda</button>
                  </form>
                </details>
              </section>
            ) : null}
          </div>

          <section className="ea-card dp-section">
            <h3>Historico</h3>
            <ul className="dp-timeline">
              {venda.eventos.map((e) => (
                <li key={e.id}>
                  <time>{dt(e.createdAt)}{e.user ? ` · ${e.user.name}` : ""}</time>
                  {e.mensagem}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
