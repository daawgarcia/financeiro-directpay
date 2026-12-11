import { z } from "zod";
import { isValidCnpj, isValidCpf, onlyDigits, parseValor } from "./validators";

const opt = z.string().trim().max(200).optional().nullable().transform((v) => (v ? v : null));

/** Validacao unica da pre-venda: usada pelo formulario do app e pela API do CRM. */
export const vendaSchema = z.object({
  numeroCaixa: z.string("Informe o numero da caixa").trim().min(1, "Informe o numero da caixa").max(50),
  dentistaNome: z.string("Informe o dentista").trim().min(2, "Informe o dentista").max(200),
  dentistaCro: opt,
  dentistaDocumento: opt
    .refine((v) => !v || isValidCpf(v) || isValidCnpj(v), "CPF/CNPJ do dentista invalido")
    .transform((v) => (v ? onlyDigits(v) : null)),
  pacienteNome: z.string("Informe o nome do paciente").trim().min(3, "Informe o nome do paciente").max(200),
  pacienteCpf: opt.refine((v) => !v || isValidCpf(v), "CPF invalido").transform((v) => (v ? onlyDigits(v) : null)),
  pacienteEmail: opt.refine((v) => !v || z.email().safeParse(v).success, "E-mail invalido"),
  pacienteTelefone: opt.transform((v) => (v ? onlyDigits(v) : null)),
  cep: opt.transform((v) => (v ? onlyDigits(v) : null)),
  logradouro: opt,
  numero: opt,
  complemento: opt,
  bairro: opt,
  cidade: opt,
  uf: opt,
  codigoMunicipio: opt.transform((v) => (v ? onlyDigits(v) : null)),
  valor: z
    .union([z.string(), z.number()], "Informe o valor")
    .transform((v) => (typeof v === "number" ? v : parseValor(v)))
    .refine((n) => Number.isFinite(n) && n > 0, "Valor invalido"),
  formaPagamento: z.enum(["CARTAO", "PIX"], "Forma de pagamento deve ser CARTAO ou PIX"),
  parcelasMax: z.coerce.number().int().min(1).max(21).default(1),
  observacoes: z.string().trim().max(2000).optional().nullable().transform((v) => (v ? v : null)),
});

export type VendaInput = z.infer<typeof vendaSchema>;

export function validarVenda(obj: unknown): { data: VendaInput; erro?: undefined } | { erro: string; data?: undefined } {
  const parsed = vendaSchema.safeParse(obj);
  if (!parsed.success) return { erro: parsed.error.issues.map((i) => i.message).join(" · ") };
  const data = parsed.data;
  if (data.formaPagamento === "PIX") data.parcelasMax = 1;
  return { data };
}
