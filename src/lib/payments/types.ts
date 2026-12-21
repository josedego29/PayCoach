// Capa propia de pagos: una interfaz interna con un adaptador por pasarela.
// Si Tilopay u ONVO cambian condiciones, se cambia el adaptador, no la app.
// En la demo solo existe MockGatewayProvider (modelo marketplace estilo ONVO, simulado).
//
// v6 (Flexivo): se cobra UNA vez por paquete (o sesión extra) a la tarjeta guardada del
// cliente. No hay suscripciones mensuales. La tarjeta vive en la pasarela; nosotros solo
// guardamos los últimos 4 dígitos para mostrarlos.

import type { Client, Colones, PaymentKind, Trainer } from "@/lib/domain/types";

export type GatewayMethod = "card";

export interface ChargeInput {
  trainer: Trainer;
  client: Client;
  amountCRC: Colones;
  kind: PaymentKind;
  /** "Paquete de 8 sesiones - Andrés" */
  description: string;
  /** ID del Payment interno que este cargo liquida (viaja como metadata y vuelve en el webhook). */
  paymentId: string;
}

export interface ChargeResult {
  chargeId: string;
}

export type WebhookEventType = "payment.succeeded" | "payment.failed";

export interface WebhookEvent {
  /** ID único del evento: clave de idempotencia. */
  id: string;
  type: WebhookEventType;
  data: {
    chargeId: string;
    paymentId: string;
    merchantAccountId: string;
    clientId: string;
    amountCRC: Colones;
    method: GatewayMethod;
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
  /**
   * Cobra a la tarjeta guardada del cliente "en nombre de" la cuenta conectada del coach.
   * La confirmación llega aparte, por webhook firmado (como en una pasarela real).
   */
  createCharge(input: ChargeInput): Promise<ChargeResult>;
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
