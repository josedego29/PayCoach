// Capa propia de pagos: una interfaz interna con un adaptador por pasarela.
// Si Tilopay u ONVO cambian condiciones, se cambia el adaptador, no la app.
// En la demo solo existe MockGatewayProvider (modelo marketplace estilo ONVO, simulado).

import type { Client, Colones, Plan, Trainer } from "@/lib/domain/types";

export type GatewayMethod = "card" | "sinpe";

export interface CheckoutInput {
  trainer: Trainer;
  client: Client;
  amountCRC: Colones;
  method: GatewayMethod;
  description: string;
  /** URL absoluta o relativa a la que vuelve el cliente tras pagar. */
  returnUrl: string;
}

export interface CheckoutSession {
  sessionId: string;
  /** Ruta a la página de checkout de la pasarela (en la demo, /mock-gateway/checkout/[sessionId]). */
  checkoutUrl: string;
}

export interface SubscriptionInput {
  trainer: Trainer;
  client: Client;
  plan: Plan;
}

export type WebhookEventType = "payment.succeeded" | "payment.failed";

export interface WebhookEvent {
  /** ID único del evento: clave de idempotencia. */
  id: string;
  type: WebhookEventType;
  data: {
    sessionId: string;
    merchantAccountId: string;
    clientId: string;
    amountCRC: Colones;
    method: GatewayMethod;
    /** ID de cargo o referencia SINPE de la pasarela. */
    reference: string;
    gatewayFeeCRC: Colones;
    platformFeeCRC: Colones;
  };
}

export class InvalidSignatureError extends Error {
  constructor(message = "Firma de webhook inválida") {
    super(message);
    this.name = "InvalidSignatureError";
  }
}

export interface PaymentProvider {
  readonly name: string;
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>;
  createSubscription(input: SubscriptionInput): Promise<{ subscriptionId: string; customerId: string }>;
  /**
   * Verifica la firma sobre el cuerpo crudo y devuelve el evento.
   * Rechaza con InvalidSignatureError si la firma no calza.
   * Async porque usa Web Crypto (crypto.subtle), que existe en navegador y en Node 22.
   */
  verifyWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent>;
}

/** Header de firma de la pasarela simulada (ONVO real usa X-Onvo-Signature). */
export const MOCK_SIGNATURE_HEADER = "x-mock-signature";

/** Tarifas simuladas, etiquetadas como tales en la UI. No son tarifas reales de ninguna pasarela. */
export const MOCK_GATEWAY_FEE_RATE = 0.035;
export const PLATFORM_FEE_RATE = 0.01;
