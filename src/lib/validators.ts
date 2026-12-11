export function onlyDigits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

export function isValidCpf(value: string | null | undefined) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export function formatCpf(value: string | null | undefined) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11) return value ?? "";
  return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

export function formatBRL(value: number | string | { toString(): string } | null | undefined) {
  if (value === null || value === undefined) return "-";
  const n = typeof value === "number" ? value : Number(value.toString());
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Converte "1.234,56" ou "1234.56" em numero. */
export function parseValor(value: string | null | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return NaN;
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  return Number(normalized);
}

export const UFS = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR",
  "PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
] as const;

type DadosNf = {
  pacienteCpf?: string | null;
  pacienteEmail?: string | null;
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  codigoMunicipio?: string | null;
};

/** Lista o que falta para emitir a NF-e de pessoa fisica. */
export function pendenciasNf(v: DadosNf) {
  const faltando: string[] = [];
  if (!isValidCpf(v.pacienteCpf)) faltando.push("CPF valido");
  if (onlyDigits(v.cep).length !== 8) faltando.push("CEP");
  if (!v.logradouro?.trim()) faltando.push("Logradouro");
  if (!v.numero?.trim()) faltando.push("Numero");
  if (!v.bairro?.trim()) faltando.push("Bairro");
  if (!v.cidade?.trim()) faltando.push("Cidade");
  if (!v.uf?.trim()) faltando.push("UF");
  if (onlyDigits(v.codigoMunicipio).length !== 7) faltando.push("Codigo IBGE do municipio (preenchido pelo CEP)");
  return faltando;
}

export function isValidCnpj(value: string | null | undefined) {
  const c = onlyDigits(value);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (len: number) => {
    const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + p * Number(c[i]), 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13]);
}

export function formatDocumento(value: string | null | undefined) {
  const d = onlyDigits(value);
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return formatCpf(d);
}
