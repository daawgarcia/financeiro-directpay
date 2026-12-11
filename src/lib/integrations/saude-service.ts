/**
 * Saude Service: link de pagamento no cartao (ate 21x).
 * A API ainda precisa ser solicitada. Enquanto isso:
 *
 * SAUDE_SERVICE_MODE=manual -> o financeiro cria o link no portal e cola no app (padrao)
 * SAUDE_SERVICE_MODE=mock   -> gera um link falso para testes
 * SAUDE_SERVICE_MODE=api    -> usa criarLinkViaApi(), a ser escrito com a documentacao deles
 */
import { IntegrationError } from "./http";

export type LinkCartao = {
  idExterno: string;
  url: string;
  expiraEm?: Date;
};

type EntradaLink = {
  vendaId: string;
  pacienteNome: string;
  pacienteCpf?: string | null;
  pacienteEmail?: string | null;
  valor: number;
  parcelasMax: number;
  numeroCaixa: string;
};

export const MAX_PARCELAS = 21;

export function saudeServiceMode() {
  return (process.env.SAUDE_SERVICE_MODE ?? "manual").toLowerCase();
}

export async function criarLinkCartao(e: EntradaLink): Promise<LinkCartao> {
  const modo = saudeServiceMode();
  if (modo === "mock") {
    return { idExterno: `SS-MOCK-${e.vendaId}-${Date.now()}`, url: `https://exemplo.invalid/pagar/${e.vendaId}?parcelas=${e.parcelasMax}` };
  }
  if (modo === "api") {
    return criarLinkViaApi(e);
  }
  throw new IntegrationError("Saude Service", "modo manual: cole o link criado no portal");
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function criarLinkViaApi(_e: EntradaLink): Promise<LinkCartao> {
  // Preencher quando a Saude Service enviar a documentacao:
  // 1. autenticacao (SAUDE_SERVICE_BASE_URL, SAUDE_SERVICE_TOKEN)
  // 2. criar link com nome/CPF do paciente, valor, parcelas maximas e referencia = vendaId
  // 3. devolver id e URL; registrar webhook para /api/webhooks/saude-service/{SAUDE_SERVICE_WEBHOOK_TOKEN}
  throw new IntegrationError("Saude Service", "integracao via API ainda nao implementada (aguardando documentacao)");
}

/**
 * Normaliza a notificacao de pagamento da Saude Service.
 * O formato real sera ajustado com a documentacao; aceita os nomes mais comuns.
 */
export function lerWebhookSaudeService(body: Record<string, unknown>) {
  const id = String(body.id ?? body.link_id ?? body.payment_link_id ?? body.referencia ?? "");
  const status = String(body.status ?? body.situacao ?? "").toLowerCase();
  const valor = body.valor ?? body.amount ?? body.value;
  const pago = ["paid", "pago", "aprovado", "approved", "captured", "confirmado"].includes(status);
  return { idExterno: id, pago, valorPago: valor !== undefined ? Number(valor) : undefined };
}
