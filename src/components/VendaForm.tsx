"use client";

import { useState } from "react";
import { UFS } from "@/lib/validators";

export type VendaFormValues = {
  numeroCaixa?: string;
  dentistaNome?: string;
  dentistaCro?: string | null;
  dentistaDocumento?: string | null;
  pacienteNome?: string;
  pacienteCpf?: string | null;
  pacienteEmail?: string | null;
  pacienteTelefone?: string | null;
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  codigoMunicipio?: string | null;
  valor?: string;
  formaPagamento?: "CARTAO" | "PIX";
  parcelasMax?: number;
  observacoes?: string | null;
};

export function VendaForm({
  action,
  values = {},
  submitLabel,
}: {
  action: (formData: FormData) => void | Promise<void>;
  values?: VendaFormValues;
  submitLabel: string;
}) {
  const [forma, setForma] = useState(values.formaPagamento ?? "CARTAO");
  const [endereco, setEndereco] = useState({
    logradouro: values.logradouro ?? "",
    bairro: values.bairro ?? "",
    cidade: values.cidade ?? "",
    uf: values.uf ?? "",
    codigoMunicipio: values.codigoMunicipio ?? "",
  });
  const [cepMsg, setCepMsg] = useState("");

  async function buscarCep(cep: string) {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setCepMsg("Buscando CEP...");
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) {
        setCepMsg("CEP nao encontrado. Preencha o endereco manualmente.");
        return;
      }
      setEndereco({
        logradouro: data.logradouro || endereco.logradouro,
        bairro: data.bairro || endereco.bairro,
        cidade: data.localidade || "",
        uf: data.uf || "",
        codigoMunicipio: data.ibge || "",
      });
      setCepMsg("");
    } catch {
      setCepMsg("Nao foi possivel consultar o CEP agora.");
    }
  }

  const set = (k: keyof typeof endereco) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setEndereco({ ...endereco, [k]: e.target.value });

  return (
    <form action={action} className="dp-section ea-card">
      <h3>Caso</h3>
      <div className="dp-grid">
        <label className="dp-label">Nº do caso (caixa) *
          <input className="ea-field" name="numeroCaixa" defaultValue={values.numeroCaixa} required />
        </label>
        <label className="dp-label">Nome do dentista *
          <input className="ea-field" name="dentistaNome" defaultValue={values.dentistaNome} required />
        </label>
        <label className="dp-label">CRO do dentista
          <input className="ea-field" name="dentistaCro" defaultValue={values.dentistaCro ?? ""} />
        </label>
        <label className="dp-label">CPF/CNPJ do dentista
          <input className="ea-field" name="dentistaDocumento" defaultValue={values.dentistaDocumento ?? ""} />
        </label>
      </div>

      <h3>Pagamento</h3>
      <div className="dp-grid">
        <label className="dp-label">Valor (R$) *
          <input className="ea-field" name="valor" inputMode="decimal" placeholder="0,00" defaultValue={values.valor} required />
        </label>
        <label className="dp-label">Forma *
          <select className="ea-field" name="formaPagamento" value={forma} onChange={(e) => setForma(e.target.value as "CARTAO" | "PIX")}>
            <option value="CARTAO">Cartao (Rede ate 12x / Saude Service ate 21x)</option>
            <option value="PIX">Pix (Caixa)</option>
          </select>
        </label>
        {forma === "CARTAO" ? (
          <label className="dp-label">Parcelas (maximo) *
            <select className="ea-field" name="parcelasMax" defaultValue={values.parcelasMax ?? 21}>
              {Array.from({ length: 21 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}x</option>
              ))}
            </select>
          </label>
        ) : <input type="hidden" name="parcelasMax" value="1" />}
      </div>

      <h3>Paciente</h3>
      <p className="dp-muted">Para gerar o link basta o nome. Para emitir a NF-e precisamos de CPF e endereco completo.</p>
      <div className="dp-grid">
        <label className="dp-label">Nome completo *
          <input className="ea-field" name="pacienteNome" defaultValue={values.pacienteNome} required />
        </label>
        <label className="dp-label">CPF
          <input className="ea-field" name="pacienteCpf" inputMode="numeric" placeholder="000.000.000-00" defaultValue={values.pacienteCpf ?? ""} />
        </label>
        <label className="dp-label">E-mail
          <input className="ea-field" name="pacienteEmail" type="email" defaultValue={values.pacienteEmail ?? ""} />
        </label>
        <label className="dp-label">Telefone
          <input className="ea-field" name="pacienteTelefone" inputMode="tel" defaultValue={values.pacienteTelefone ?? ""} />
        </label>
      </div>
      <div className="dp-grid">
        <label className="dp-label">CEP <small>{cepMsg}</small>
          <input className="ea-field" name="cep" inputMode="numeric" defaultValue={values.cep ?? ""} onBlur={(e) => buscarCep(e.target.value)} />
        </label>
        <label className="dp-label">Logradouro
          <input className="ea-field" name="logradouro" value={endereco.logradouro} onChange={set("logradouro")} />
        </label>
        <label className="dp-label">Numero
          <input className="ea-field" name="numero" defaultValue={values.numero ?? ""} />
        </label>
        <label className="dp-label">Complemento
          <input className="ea-field" name="complemento" defaultValue={values.complemento ?? ""} />
        </label>
        <label className="dp-label">Bairro
          <input className="ea-field" name="bairro" value={endereco.bairro} onChange={set("bairro")} />
        </label>
        <label className="dp-label">Cidade
          <input className="ea-field" name="cidade" value={endereco.cidade} onChange={set("cidade")} />
        </label>
        <label className="dp-label">UF
          <select className="ea-field" name="uf" value={endereco.uf} onChange={set("uf")}>
            <option value="">-</option>
            {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </label>
        <label className="dp-label">Codigo IBGE <small>vem do CEP</small>
          <input className="ea-field" name="codigoMunicipio" value={endereco.codigoMunicipio} onChange={set("codigoMunicipio")} />
        </label>
      </div>

      <label className="dp-label">Observacoes
        <textarea className="ea-field" name="observacoes" rows={3} defaultValue={values.observacoes ?? ""} />
      </label>

      <div className="dp-actions">
        <button className="ea-button ea-button-primary" type="submit">{submitLabel}</button>
      </div>
    </form>
  );
}
