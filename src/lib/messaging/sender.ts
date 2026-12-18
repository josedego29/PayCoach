// Mensajería saliente. En el demo, el "WhatsApp" es una bandeja en memoria.
// Cambiar a la API real de WhatsApp Cloud = nuevo adaptador de MessageSender.

import type { ISODate, Reminder, ReminderKind } from "@/lib/domain/types";
import { db, newId, nowISO, type StoredReminder } from "@/lib/store/store";

export interface OutboundMessage {
  trainerId: string;
  clientId: string;
  kind: ReminderKind;
  /** E.164 */
  to: string;
  body: string;
  sentOn: ISODate;
  automatic: boolean;
}

export interface MessageSender {
  /** Síncrono porque el sender simulado solo escribe en memoria. */
  send(message: OutboundMessage): Reminder;
}

export class MockWhatsAppSender implements MessageSender {
  send(message: OutboundMessage): Reminder {
    const state = db();
    const stored: StoredReminder = {
      id: newId("rem"),
      ...message,
      providerMessageId: `wamid.mock.${newId("m")}.${nowISO()}`,
      period: state.periods[message.clientId] ?? 0,
    };
    state.reminders.push(stored);
    return stored;
  }
}

export function getMessageSender(): MessageSender {
  return new MockWhatsAppSender();
}
