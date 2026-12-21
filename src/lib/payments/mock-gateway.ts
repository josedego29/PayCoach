// Pasarela simulada (modelo marketplace estilo ONVO). Cobra a la tarjeta guardada del cliente
// en nombre de la cuenta conectada del coach; la confirmación llega por webhook firmado.
// Nunca se guardan datos de tarjeta: solo IDs de la pasarela.

import { computeFees } from "@/lib/domain/logic";
import {
  InvalidSignatureError,
  MOCK_SIGNATURE_HEADER,
  type ChargeInput,
  type ChargeResult,
  type PaymentProvider,
  type WebhookEvent,
  type WebhookEventType,
} from "@/lib/payments/types";

export class WebhookPayloadError extends Error {
  constructor(message = "Payload de webhook inválido") {
    super(message);
    this.name = "WebhookPayloadError";
  }
}

/** Secreto demo del webhook. */
export function webhookSecret(): string {
  return "demo-secret";
}

const encoder = new TextEncoder();

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 hex del cuerpo crudo (Web Crypto). */
export async function signPayload(rawBody: string, secret = webhookSecret()): Promise<string> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(new Uint8Array(await subtle.sign("HMAC", key, encoder.encode(rawBody))));
}

/** Comparación en tiempo constante (XOR acumulado) de dos cadenas hex en minúsculas. */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signatureMatches(rawBody: string, signature: string | null): Promise<boolean> {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  return constantTimeEqual(await signPayload(rawBody), signature.toLowerCase());
}

function isEvent(value: unknown): value is WebhookEvent {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Partial<WebhookEvent>;
  const d = e.data as Partial<WebhookEvent["data"]> | undefined;
  return (
    typeof e.id === "string" &&
    e.id.length > 0 &&
    (e.type === "payment.succeeded" || e.type === "payment.failed") &&
    !!d &&
    typeof d.chargeId === "string" &&
    typeof d.paymentId === "string" &&
    typeof d.merchantAccountId === "string" &&
    typeof d.clientId === "string" &&
    Number.isInteger(d.amountCRC) &&
    (d.amountCRC as number) > 0 &&
    d.method === "card" &&
    Number.isInteger(d.gatewayFeeCRC) &&
    Number.isInteger(d.platformFeeCRC)
  );
}

export class MockGatewayProvider implements PaymentProvider {
  readonly name = "mock-gateway";

  async createCharge(input: ChargeInput): Promise<ChargeResult> {
    if (!input.trainer.merchantAccountId) throw new Error("Este entrenador no tiene cuenta de pasarela conectada.");
    if (!input.client.cardLast4) throw new Error("El cliente no tiene una tarjeta guardada.");
    if (!Number.isInteger(input.amountCRC) || input.amountCRC <= 0) throw new Error("El monto del cobro no es válido.");
    return { chargeId: `ch_mock_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 14)}` };
  }

  async verifyWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent> {
    if (!(await signatureMatches(rawBody, headers.get(MOCK_SIGNATURE_HEADER)))) throw new InvalidSignatureError();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new WebhookPayloadError("El cuerpo del webhook no es JSON válido");
    }
    if (!isEvent(parsed)) throw new WebhookPayloadError();
    return parsed;
  }
}

/**
 * Evento que la pasarela simulada "envía" cuando liquida un cargo. En la versión estática no hay
 * servidor: el evento se firma y se pasa por verifyWebhook + processWebhookEvent en el navegador.
 */
export function buildChargeEvent(
  input: ChargeInput,
  charge: ChargeResult,
  type: WebhookEventType = "payment.succeeded",
  eventId = `evt_${globalThis.crypto.randomUUID()}`,
): WebhookEvent {
  const fees = computeFees(input.amountCRC);
  return {
    id: eventId,
    type,
    data: {
      chargeId: charge.chargeId,
      paymentId: input.paymentId,
      merchantAccountId: input.trainer.merchantAccountId,
      clientId: input.client.id,
      amountCRC: input.amountCRC,
      method: "card",
      gatewayFeeCRC: fees.gatewayFeeCRC,
      platformFeeCRC: fees.platformFeeCRC,
    },
  };
}

/** Firma el evento (HMAC-SHA256 sobre el cuerpo crudo) y devuelve cuerpo y headers como una entrega real. */
export async function signEvent(event: WebhookEvent): Promise<{ rawBody: string; headers: Headers }> {
  const rawBody = JSON.stringify(event);
  return { rawBody, headers: new Headers({ [MOCK_SIGNATURE_HEADER]: await signPayload(rawBody) }) };
}

/** Para cambiar de pasarela se cambia el adaptador que devuelve esta función. */
export function getPaymentProvider(): PaymentProvider {
  return new MockGatewayProvider();
}
