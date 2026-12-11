import type { StatusVenda } from "@prisma/client";

export const STATUS_LABEL: Record<StatusVenda, string> = {
  PRE_VENDA: "Pre-venda",
  LINK_GERADO: "Link enviado",
  PAGO: "Pago",
  FATURANDO: "Faturando",
  FATURADO: "Faturado",
  ERRO_FATURAMENTO: "Erro no faturamento",
  CANCELADO: "Cancelado",
};

export const STATUS_TONE: Record<StatusVenda, string> = {
  PRE_VENDA: "neutral",
  LINK_GERADO: "info",
  PAGO: "success",
  FATURANDO: "info",
  FATURADO: "done",
  ERRO_FATURAMENTO: "danger",
  CANCELADO: "muted",
};

/** Transicoes permitidas. Mantem o fluxo previsivel e auditavel. */
const TRANSICOES: Record<StatusVenda, StatusVenda[]> = {
  PRE_VENDA: ["LINK_GERADO", "PAGO", "CANCELADO"],
  LINK_GERADO: ["LINK_GERADO", "PAGO", "CANCELADO"],
  PAGO: ["FATURANDO", "CANCELADO"],
  FATURANDO: ["FATURADO", "ERRO_FATURAMENTO"],
  ERRO_FATURAMENTO: ["FATURANDO", "CANCELADO"],
  FATURADO: [],
  CANCELADO: [],
};

export function podeIr(de: StatusVenda, para: StatusVenda) {
  return TRANSICOES[de].includes(para);
}

export function podeEditarDados(status: StatusVenda) {
  return status === "PRE_VENDA" || status === "LINK_GERADO" || status === "PAGO" || status === "ERRO_FATURAMENTO";
}
