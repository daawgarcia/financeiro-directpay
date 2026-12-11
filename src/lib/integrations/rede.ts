/**
 * Rede (Itau): link de pagamento no cartao, normalmente ate 12x.
 * A Rede nao publica uma API aberta de link de pagamento; a API e.Rede e de transacao com dados do cartao.
 * Por isso o padrao e o modo manual, igual a Saude Service:
 *
 * REDE_MODE=manual -> o financeiro cria o link no portal da Rede e cola no app (padrao)
 * REDE_MODE=mock   -> gera um link falso para testes
 */
import { IntegrationError } from "./http";
import type { LinkCartao } from "./saude-service";

export const MAX_PARCELAS_REDE = 12;

export function redeMode() {
  return (process.env.REDE_MODE ?? "manual").toLowerCase();
}

export async function criarLinkRede(e: { referencia: string; valor: number; parcelasMax: number }): Promise<LinkCartao> {
  if (redeMode() === "mock") {
    return { idExterno: `REDE-MOCK-${e.referencia}-${Date.now()}`, url: `https://exemplo.invalid/rede/${e.referencia}?parcelas=${e.parcelasMax}` };
  }
  throw new IntegrationError("Rede", "modo manual: cole o link criado no portal da Rede");
}
