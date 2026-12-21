// Procesamiento de eventos de la pasarela (ya verificados). Idempotente por event.id.

import { WebhookPayloadError } from "@/lib/payments/mock-gateway";
import type { WebhookEvent } from "@/lib/payments/types";
import { commit, db, settlePaid } from "@/lib/store/store";

export type WebhookResult = { duplicate: boolean };

export function processWebhookEvent(event: WebhookEvent): WebhookResult {
  const state = db();
  if (state.processedEvents.has(event.id)) return { duplicate: true };

  const { data } = event;
  const payment = state.payments.find((p) => p.id === data.paymentId);
  if (!payment) throw new WebhookPayloadError("Pago desconocido");
  const trainer = state.trainer;
  if (payment.trainerId !== trainer.id || trainer.merchantAccountId !== data.merchantAccountId) {
    throw new WebhookPayloadError("La cuenta conectada no corresponde al entrenador del cliente");
  }
  if (payment.clientId !== data.clientId) throw new WebhookPayloadError("Cliente no corresponde al pago");
  if (payment.amountCRC !== data.amountCRC) throw new WebhookPayloadError("El monto no coincide con el pago");

  // Un pago que ya no está en espera (otro evento lo liquidó): no se hace nada.
  if (payment.method !== "card" || payment.status !== "pending_confirmation") {
    state.processedEvents.add(event.id);
    commit();
    return { duplicate: true };
  }

  if (event.type === "payment.succeeded") {
    settlePaid(
      payment,
      {
        gatewayFeeCRC: data.gatewayFeeCRC,
        platformFeeCRC: data.platformFeeCRC,
        netToTrainerCRC: data.amountCRC - data.gatewayFeeCRC - data.platformFeeCRC,
      },
      data.chargeId,
    );
  } else {
    payment.status = "failed";
    payment.reference = data.chargeId;
    delete state.cardIntents[payment.id];
  }
  state.processedEvents.add(event.id);
  commit();
  return { duplicate: false };
}
