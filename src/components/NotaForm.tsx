"use client";

import { useState } from "react";
import { UFS } from "@/lib/validators";

type Opcao = { codigo: string; nome: string };
type Item = { produto: string; descricao: string; quantidade: string; valorUnitario: string };

export type NotaFormValues = {
  operacao?: string;
  tipoPessoa?: "F" | "J";
  documento?: string;
  nome?: string;
  inscricaoEstadual?: string | null;
  email?: string | null;
  telefone?: string | null;
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string | null;
  bairro?: string;
  cidade?: string;
  uf?: string;
  codigoMunicipio?: string;
  condicaoPagamento?: string | null;
  formaCobranca?: string;
  parcelasMax?: number;
  emitirQuando?: string;
  operadoraCartao?: string | null;
  observacoes?: string | null;
  itens?: Item[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: string) => {
  const t = v.trim();
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t) || 0;
};

export function NotaForm({
  action,
  operacoes,
  condicoes,
  values = {},
}: {
  action: (formData: FormData) => void | Promise<void>;
  operacoes: Opcao[];
  condicoes: Opcao[];
  values?: NotaFormValues;
}) {
  const [tipo, setTipo] = useState<"F" | "J">(values.tipoPessoa ?? "F");
  const [forma, setForma] = useState(values.formaCobranca ?? "PROTHEUS");
  const [quando, setQuando] = useState(values.emitirQuando ?? "PAGAMENTO");
  const [parcelas, setParcelas] = useState(String(values.parcelasMax ?? 1));
  const [operadora, setOperadora] = useState(values.operadoraCartao ?? "REDE");
  const [itens, setItens] = useState<Item[]>(values.itens?.length ? values.itens : [{ produto: "", descricao: "", quantidade: "1", valorUnitario: "" }]);
  const [end, setEnd] = useState({
    logradouro: values.logradouro ?? "",
    bairro: values.bairro ?? "",
    cidade: values.cidade ?? "",
    uf: values.uf ?? "",
    codigoMunicipio: values.codigoMunicipio ?? "",
  });
  const [cepMsg, setCepMsg] = useState("");

  async function buscarCep(cep: string) {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8) return;
    setCepMsg("Buscando...");
    try {
      const data = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json();
      if (data.erro) return setCepMsg("CEP nao encontrado.");
      setEnd({ logradouro: data.logradouro || end.logradouro, bairro: data.bairro || end.bairro, cidade: data.localidade, uf: data.uf, codigoMunicipio: data.ibge });
      setCepMsg("");
    } catch {
      setCepMsg("Nao foi possivel consultar o CEP.");
    }
  }

  const setItem = (i: number, k: keyof Item, v: string) => setItens(itens.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const total = itens.reduce((s, i) => s + num(i.quantidade) * num(i.valorUnitario), 0);
  const setE = (k: keyof typeof end) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEnd({ ...end, [k]: e.target.value });

  return (
    <form action={action} className="dp-section ea-card">
      <input type="hidden" name="itens" value={JSON.stringify(itens)} />
      <h3>Operacao</h3>
      <div className="dp-grid">
        <label className="dp-label">Tipo de operacao *
          <select className="ea-field" name="operacao" defaultValue={values.operacao ?? operacoes[0]?.codigo} required>
            {operacoes.map((o) => <option key={o.codigo} value={o.codigo}>{o.nome}</option>)}
          </select>
        </label>
      </div>

      <h3>Pagamento</h3>
      <div className="dp-grid">
        <label className="dp-label">Forma de pagamento *
          <select className="ea-field" name="formaCobranca" value={forma} onChange={(e) => setForma(e.target.value)}>
            <option value="PROTHEUS">Boleto ou a vista (condicao do Protheus)</option>
            <option value="PIX">Pix (Caixa)</option>
            <option value="CARTAO">Cartao (Rede ou Saude Service)</option>
          </select>
        </label>
        {forma === "PROTHEUS" ? (
          <label className="dp-label">Condicao de pagamento <small>com boleto, o Protheus gera os titulos via CNAB</small>
            <select className="ea-field" name="condicaoPagamento" defaultValue={values.condicaoPagamento ?? ""}>
              <option value="">Padrao da operacao</option>
              {condicoes.map((o) => <option key={o.codigo} value={o.codigo}>{o.nome}</option>)}
            </select>
          </label>
        ) : (
          <label className="dp-label">Emitir a NF *
            <select className="ea-field" name="emitirQuando" value={quando} onChange={(e) => setQuando(e.target.value)}>
              <option value="PAGAMENTO">Depois que o pagamento for confirmado</option>
              <option value="AGORA">Agora, junto com a cobranca</option>
            </select>
          </label>
        )}
        {forma === "CARTAO" ? (
          <label className="dp-label">Parcelas (maximo) *
            <select className="ea-field" name="parcelasMax" value={parcelas} onChange={(e) => { setParcelas(e.target.value); setOperadora(Number(e.target.value) <= 12 ? "REDE" : "SAUDE_SERVICE"); }}>
              {Array.from({ length: 21 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
            </select>
          </label>
        ) : null}
        {forma === "CARTAO" ? (
          <label className="dp-label">Operadora * <small>ate 12x Rede, acima Saude Service</small>
            <select className="ea-field" name="operadoraCartao" value={operadora} onChange={(e) => setOperadora(e.target.value)}>
              <option value="REDE">Rede</option>
              <option value="SAUDE_SERVICE">Saude Service</option>
            </select>
          </label>
        ) : null}
      </div>

      <h3>Cliente</h3>
      <div className="dp-grid">
        <label className="dp-label">Pessoa *
          <select className="ea-field" name="tipoPessoa" value={tipo} onChange={(e) => setTipo(e.target.value as "F" | "J")}>
            <option value="F">Fisica (CPF)</option>
            <option value="J">Juridica (CNPJ)</option>
          </select>
        </label>
        <label className="dp-label">{tipo === "F" ? "CPF" : "CNPJ"} *
          <input className="ea-field" name="documento" inputMode="numeric" defaultValue={values.documento} required />
        </label>
        <label className="dp-label">{tipo === "F" ? "Nome completo" : "Razao social"} *
          <input className="ea-field" name="nome" defaultValue={values.nome} required />
        </label>
        {tipo === "J" ? (
          <label className="dp-label">Inscricao estadual <small>vazio ou ISENTO se nao contribuinte</small>
            <input className="ea-field" name="inscricaoEstadual" defaultValue={values.inscricaoEstadual ?? ""} />
          </label>
        ) : null}
        <label className="dp-label">E-mail
          <input className="ea-field" name="email" type="email" defaultValue={values.email ?? ""} />
        </label>
        <label className="dp-label">Telefone
          <input className="ea-field" name="telefone" defaultValue={values.telefone ?? ""} />
        </label>
      </div>
      <div className="dp-grid">
        <label className="dp-label">CEP * <small>{cepMsg}</small>
          <input className="ea-field" name="cep" inputMode="numeric" defaultValue={values.cep} onBlur={(e) => buscarCep(e.target.value)} required />
        </label>
        <label className="dp-label">Logradouro *
          <input className="ea-field" name="logradouro" value={end.logradouro} onChange={setE("logradouro")} required />
        </label>
        <label className="dp-label">Numero *
          <input className="ea-field" name="numero" defaultValue={values.numero} required />
        </label>
        <label className="dp-label">Complemento
          <input className="ea-field" name="complemento" defaultValue={values.complemento ?? ""} />
        </label>
        <label className="dp-label">Bairro *
          <input className="ea-field" name="bairro" value={end.bairro} onChange={setE("bairro")} required />
        </label>
        <label className="dp-label">Cidade *
          <input className="ea-field" name="cidade" value={end.cidade} onChange={setE("cidade")} required />
        </label>
        <label className="dp-label">UF *
          <select className="ea-field" name="uf" value={end.uf} onChange={setE("uf")} required>
            <option value="">-</option>
            {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="dp-label">Codigo IBGE * <small>vem do CEP</small>
          <input className="ea-field" name="codigoMunicipio" value={end.codigoMunicipio} onChange={setE("codigoMunicipio")} required />
        </label>
      </div>

      <h3>Itens</h3>
      <table className="dp-table">
        <thead><tr><th>Produto (codigo Protheus)</th><th>Descricao</th><th>Qtd</th><th>Valor unit.</th><th>Total</th><th></th></tr></thead>
        <tbody>
          {itens.map((it, i) => (
            <tr key={i}>
              <td><input className="ea-field" value={it.produto} onChange={(e) => setItem(i, "produto", e.target.value)} required /></td>
              <td><input className="ea-field" value={it.descricao} onChange={(e) => setItem(i, "descricao", e.target.value)} /></td>
              <td style={{ width: 90 }}><input className="ea-field" inputMode="decimal" value={it.quantidade} onChange={(e) => setItem(i, "quantidade", e.target.value)} required /></td>
              <td style={{ width: 140 }}><input className="ea-field" inputMode="decimal" placeholder="0,00" value={it.valorUnitario} onChange={(e) => setItem(i, "valorUnitario", e.target.value)} required /></td>
              <td>{brl(num(it.quantidade) * num(it.valorUnitario))}</td>
              <td>
                {itens.length > 1 ? (
                  <button type="button" className="ea-button dp-button-danger" onClick={() => setItens(itens.filter((_, idx) => idx !== i))}>Remover</button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="dp-head">
        <button type="button" className="ea-button ea-button-secondary" onClick={() => setItens([...itens, { produto: "", descricao: "", quantidade: "1", valorUnitario: "" }])}>
          Adicionar item
        </button>
        <strong style={{ color: "var(--ea-blue-900)" }}>Total: {brl(total)}</strong>
      </div>

      <label className="dp-label">Observacoes (vao para a nota)
        <textarea className="ea-field" name="observacoes" rows={2} defaultValue={values.observacoes ?? ""} />
      </label>

      <div className="dp-actions">
        <button className="ea-button ea-button-secondary" type="submit" name="acao" value="salvar">Salvar rascunho</button>
        <button className="ea-button ea-button-primary" type="submit" name="acao" value="emitir">
          {forma === "PROTHEUS" ? "Salvar e emitir NF-e" : quando === "PAGAMENTO" ? "Salvar e gerar cobranca" : "Salvar, emitir NF-e e gerar cobranca"}
        </button>
      </div>
    </form>
  );
}
