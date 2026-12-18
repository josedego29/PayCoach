// Contrato de dominio de PayCoach (demo). Lo define el agente de decisiones.
// No cambiar nombres ni formas sin acordarlo: UI y backend programan contra esto.

/** Montos en colones enteros. El colón no usa céntimos en la práctica. */
export type Colones = number;

/** Fecha de calendario en Costa Rica, formato YYYY-MM-DD. */
export type ISODate = string;

/** Fecha y hora ISO 8601 completa. */
export type ISODateTime = string;

/**
 * Plan gratis: hasta 3 clientes, solo SINPE manual, recordatorios incluidos.
 * Plan pagado: clientes ilimitados, tarjeta y SINPE automático vía pasarela.
 * (Decisión del plan: separar por cantidad de clientes, no por funciones.)
 */
export type TrainerTier = "free" | "paid";

export const FREE_TIER_CLIENT_LIMIT = 3;

export interface Trainer {
  id: string;
  name: string;
  /** Número SINPE Móvil personal, formato "8888-8888". Usado en SINPE manual. */
  sinpePhone: string;
  tier: TrainerTier;
  /**
   * ID de la cuenta conectada del entrenador en la pasarela (modelo marketplace).
   * La plataforma cobra "en nombre de" esta cuenta: el dinero nunca pasa por nosotros.
   * null en el plan gratis.
   */
  merchantAccountId: string | null;
}

/** monthly: mensualidad. sessions: paquete de N sesiones. */
export type PlanKind = "monthly" | "sessions";

export interface Plan {
  id: string;
  trainerId: string;
  name: string;
  kind: PlanKind;
  priceCRC: Colones;
  /** Solo para kind = "sessions". */
  sessionCount: number | null;
}

/**
 * card: cobro automático con tarjeta tokenizada en la pasarela.
 * sinpe_gateway: SINPE Móvil a la pasarela, confirmado por webhook.
 * sinpe_manual: SINPE al número del entrenador; el entrenador toca "Confirmar".
 */
export type PaymentMethod = "card" | "sinpe_gateway" | "sinpe_manual";

export interface Client {
  id: string;
  trainerId: string;
  name: string;
  /** WhatsApp en formato E.164, p. ej. "+50688887777". */
  whatsapp: string;
  planId: string;
  /** Token no adivinable para el enlace del cliente /c/[accessToken]. Sin cuenta ni contraseña. */
  accessToken: string;
  preferredMethod: PaymentMethod;
  /** Plan mensual: último día cubierto por el pago. null si nunca ha pagado. */
  paidThrough: ISODate | null;
  /** Plan de sesiones: sesiones que le quedan. null en plan mensual. */
  sessionsRemaining: number | null;
  /** IDs de la pasarela. Nunca guardamos números de tarjeta. */
  gatewayCustomerId: string | null;
  gatewaySubscriptionId: string | null;
  createdAt: ISODateTime;
}

/**
 * al_dia: cubierto por más de 3 días (o más de 1 sesión).
 * por_vencer: vence en 0 a 3 días (o queda 1 sesión).
 * vencido: paidThrough < hoy, nunca pagó, o 0 sesiones.
 */
export type ClientStatus = "al_dia" | "por_vencer" | "vencido";

export const DUE_SOON_DAYS = 3;

export type PaymentStatus = "pending_confirmation" | "paid" | "failed";

export interface Payment {
  id: string;
  trainerId: string;
  clientId: string;
  amountCRC: Colones;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Referencia SINPE (manual o de pasarela) o ID de cargo de la pasarela. */
  reference: string;
  /** Desglose simulado del cargo de pasarela. null en SINPE manual. */
  fees: PaymentFees | null;
  createdAt: ISODateTime;
  confirmedAt: ISODateTime | null;
}

export interface PaymentFees {
  gatewayFeeCRC: Colones;
  platformFeeCRC: Colones;
  netToTrainerCRC: Colones;
}

export type ReminderKind = "upcoming" | "due_today" | "overdue";

export interface Reminder {
  id: string;
  trainerId: string;
  clientId: string;
  kind: ReminderKind;
  /** E.164 */
  to: string;
  body: string;
  /** Fecha (CR) en que se envió; sirve para no mandar dos el mismo día. */
  sentOn: ISODate;
  providerMessageId: string;
  /** true si lo mandó el cron; false si el entrenador tocó "Enviar recordatorio". */
  automatic: boolean;
}

/** Fila de la lista de pendientes del entrenador. */
export interface PendingItem {
  client: Client;
  plan: Plan;
  status: Exclude<ClientStatus, "al_dia">;
  /** Días de atraso (>0) o días que faltan (<=0). null para planes de sesiones. */
  daysOverdue: number | null;
  amountDueCRC: Colones;
  lastReminder: Reminder | null;
}
