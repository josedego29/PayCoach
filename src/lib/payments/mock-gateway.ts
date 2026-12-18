import {
  InvalidSignatureError,
  MOCK_SIGNATURE_HEADER,
  type CheckoutInput,
  type CheckoutSession,
  type PaymentProvider,
  type SubscriptionInput,
  type WebhookEvent,
} from "@/lib/payments/types";
import { commit, db, newId } from "@/lib/store/store";

export class WebhookPayloadError extends Error {
  constructor(message = "Payload de webhook inválido") {
    super(message);
    this.name = "WebhookPayloadError";
  }
}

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
    typeof d.sessionId === "string" &&
    typeof d.merchantAccountId === "string" &&
    typeof d.clientId === "string" &&
    Number.isInteger(d.amountCRC) &&
    (d.amountCRC as number) > 0 &&
    (d.method === "card" || d.method === "sinpe") &&
    typeof d.reference === "string" &&
    Number.isInteger(d.gatewayFeeCRC) &&
    Number.isInteger(d.platformFeeCRC)
  );
}

export class MockGatewayProvider implements PaymentProvider {
  readonly name = "mock-gateway";

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const merchantAccountId = input.trainer.merchantAccountId;
    if (!merchantAccountId) throw new Error("Este entrenador no tiene cuenta de pasarela conectada.");
    const sessionId = newId("cs");
    db().checkoutSessions.set(sessionId, {
      sessionId,
      trainerId: input.trainer.id,
      clientId: input.client.id,
      merchantAccountId,
      amountCRC: input.amountCRC,
      method: input.method,
      description: input.description,
      returnUrl: input.returnUrl,
      status: "open",
    });
    commit();
    return { sessionId, checkoutUrl: `/pasarela/?session=${sessionId}` };
  }

  async createSubscription(input: SubscriptionInput): Promise<{ subscriptionId: string; customerId: string }> {
    return {
      subscriptionId: `sub_mock_${input.client.id}`,
      customerId: input.client.gatewayCustomerId ?? `cus_mock_${input.client.id}`,
    };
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

/** Para cambiar de pasarela se cambia el adaptador que devuelve esta función. */
export function getPaymentProvider(): PaymentProvider {
  return new MockGatewayProvider();
}
