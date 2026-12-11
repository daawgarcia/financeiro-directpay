import { redeMode, MAX_PARCELAS_REDE } from "./integrations/rede";
import { saudeServiceMode } from "./integrations/saude-service";

export type Operadora = "REDE" | "SAUDE_SERVICE";

export const OPERADORA_LABEL: Record<Operadora, string> = { REDE: "Rede", SAUDE_SERVICE: "Saude Service" };

/** Regra do financeiro: ate 12x pela Rede, acima disso pela Saude Service. Pode ser trocada na hora. */
export function operadoraPadrao(parcelas: number): Operadora {
  return parcelas <= MAX_PARCELAS_REDE ? "REDE" : "SAUDE_SERVICE";
}

export function lerOperadora(v: unknown, parcelas: number): Operadora {
  return v === "REDE" || v === "SAUDE_SERVICE" ? v : operadoraPadrao(parcelas);
}

export function operadoraManual(o: Operadora) {
  return o === "REDE" ? redeMode() === "manual" : saudeServiceMode() === "manual";
}

export function rotuloCartao(operadora: string | null | undefined, parcelas: number) {
  const nome = operadora === "REDE" || operadora === "SAUDE_SERVICE" ? OPERADORA_LABEL[operadora] : null;
  return `Cartao${nome ? ` (${nome})` : ""}, ate ${parcelas}x`;
}
