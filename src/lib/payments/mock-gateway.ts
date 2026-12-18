import { createHmac, timingSafeEqual } from "node:crypto";
import {
  InvalidSignatureError,
  MOCK_SIGNATURE_HEADER,
  type CheckoutInput,
  type CheckoutSession,
  type PaymentProvider,
  type SubscriptionInput,
  type WebhookEvent,
} from "@/lib/payments/types";
import { db, newId } from "@/lib/store/store";

export class WebhookPayloadError extends Error {
  constructor(message = "Payload de webhook inválido") {
    super(message);
    this.name = "WebhookPayloadError";
  }
}

export function webhookSecret(): string {
  return process.env.MOCK_WEBHOOK_SECRET ?? "demo-secret";
}

/** HMAC-SHA256 hex del cuerpo crudo. */
export function signPayload(rawBody: string, secret = webhookSecret()): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

function signatureMatches(rawBody: string, signature: string | null): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(signPayload(rawBody), "hex");
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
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
    return { sessionId, checkoutUrl: `/mock-gateway/checkout/${sessionId}` };
  }

  async createSubscription(input: SubscriptionInput): Promise<{ subscriptionId: string; customerId: string }> {
    return {
      subscriptionId: `sub_mock_${input.client.id}`,
      customerId: input.client.gatewayCustomerId ?? `cus_mock_${input.client.id}`,
    };
  }

  verifyWebhook(rawBody: string, headers: Headers): WebhookEvent {
    if (!signatureMatches(rawBody, headers.get(MOCK_SIGNATURE_HEADER))) throw new InvalidSignatureError();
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
