// Procesamiento de eventos de la pasarela (ya verificados). Idempotente por event.id.

import type { Payment } from "@/lib/domain/types";
import { WebhookPayloadError } from "@/lib/payments/mock-gateway";
import type { WebhookEvent } from "@/lib/payments/types";
import { applyPaidCoverage, clientOf, commit, db, newId, nowISO } from "@/lib/store/store";

export type WebhookResult = { duplicate: boolean };

export function processWebhookEvent(event: WebhookEvent): WebhookResult {
  const state = db();
  if (state.processedEvents.has(event.id)) return { duplicate: true };

  const { data } = event;
  const session = state.checkoutSessions.get(data.sessionId);
  if (!session) throw new WebhookPayloadError("Sesión de checkout desconocida");
  const trainer = state.trainers.find((t) => t.id === session.trainerId);
  const client = trainer && clientOf(trainer.id, data.clientId);
  if (!trainer || !client || session.clientId !== client.id) throw new WebhookPayloadError("Cliente no corresponde a la sesión");
  if (trainer.tier !== "paid" || !trainer.merchantAccountId || trainer.merchantAccountId !== data.merchantAccountId) {
    throw new WebhookPayloadError("La cuenta conectada no corresponde al entrenador del cliente");
  }
  if (data.amountCRC !== session.amountCRC) throw new WebhookPayloadError("El monto no coincide con la sesión");
  if (session.status !== "open") {
    state.processedEvents.add(event.id);
    commit();
    return { duplicate: true };
  }

  const now = nowISO();
  const succeeded = event.type === "payment.succeeded";
  const payment: Payment = {
    id: newId("pay"),
    trainerId: trainer.id,
    clientId: client.id,
    amountCRC: data.amountCRC,
    method: data.method === "card" ? "card" : "sinpe_gateway",
    status: succeeded ? "paid" : "failed",
    reference: data.reference,
    fees: succeeded
      ? {
          gatewayFeeCRC: data.gatewayFeeCRC,
          platformFeeCRC: data.platformFeeCRC,
          netToTrainerCRC: data.amountCRC - data.gatewayFeeCRC - data.platformFeeCRC,
        }
      : null,
    createdAt: now,
    confirmedAt: succeeded ? now : null,
  };
  state.payments.push(payment);
  session.status = succeeded ? "completed" : "failed";
  if (succeeded) applyPaidCoverage(trainer.id, client.id);
  state.processedEvents.add(event.id);
  commit();
  return { duplicate: false };
}
