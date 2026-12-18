// Fachada de servicios: lo ÚNICO que la UI (páginas, server actions) importa de src/lib.
// Contrato fijado por el agente de decisiones. El agente de backend implementa los cuerpos;
// el agente de UI programa contra estas firmas. No cambiar firmas sin acordarlo.
//
// Toda función que recibe trainerId filtra por él: simula el Row Level Security de Supabase.
// Un entrenador nunca puede leer ni tocar datos de otro.

import type {
  Client,
  ClientStatus,
  Colones,
  ISODate,
  Payment,
  PaymentMethod,
  PendingItem,
  Plan,
  PlanKind,
  Reminder,
  Trainer,
} from "@/lib/domain/types";

const notImplemented = (): never => {
  throw new Error("No implementado");
};

// ---------- Reloj de la demo ----------

/** Hoy en Costa Rica (America/Costa_Rica), con el desfase de días de la demo aplicado. */
export function today(): ISODate {
  return notImplemented();
}

/** Avanza el reloj de la demo N días (para mostrar vencimientos y recordatorios). */
export function advanceDemoClock(days: number): ISODate {
  void days;
  return notImplemented();
}

/** Vuelve a los datos semilla y reloj real. */
export function resetDemo(): void {
  return notImplemented();
}

// ---------- Entrenadores ----------

export function listTrainers(): Trainer[] {
  return notImplemented();
}

export function getTrainer(trainerId: string): Trainer | null {
  void trainerId;
  return notImplemented();
}

// ---------- Planes ----------

export function listPlans(trainerId: string): Plan[] {
  void trainerId;
  return notImplemented();
}

export interface CreatePlanInput {
  name: string;
  kind: PlanKind;
  priceCRC: Colones;
  sessionCount: number | null;
}

/** Lanza Error con mensaje en español si los datos no son válidos. */
export function createPlan(trainerId: string, input: CreatePlanInput): Plan {
  void trainerId;
  void input;
  return notImplemented();
}

// ---------- Clientes ----------

export interface ClientWithStatus {
  client: Client;
  plan: Plan;
  status: ClientStatus;
}

export function listClients(trainerId: string): ClientWithStatus[] {
  void trainerId;
  return notImplemented();
}

export function getClient(trainerId: string, clientId: string): ClientWithStatus | null {
  void trainerId;
  void clientId;
  return notImplemented();
}

export interface CreateClientInput {
  name: string;
  /** Acepta "8888-7777", "88887777" o "+50688887777"; se normaliza a E.164. */
  whatsapp: string;
  planId: string;
  preferredMethod: PaymentMethod;
}

/**
 * Lanza Error en español si: plan gratis con 3 clientes ya, método card/sinpe_gateway
 * en plan gratis, plan de otro entrenador, o WhatsApp inválido.
 */
export function createClient(trainerId: string, input: CreateClientInput): Client {
  void trainerId;
  void input;
  return notImplemented();
}

/** Descuenta una sesión (planes de sesiones). Lanza Error si no quedan. */
export function recordSession(trainerId: string, clientId: string): Client {
  void trainerId;
  void clientId;
  return notImplemented();
}

// ---------- Pendientes y recordatorios ----------

/** Vencidos primero (más días de atraso arriba), luego por vencer. */
export function listPending(trainerId: string): PendingItem[] {
  void trainerId;
  return notImplemented();
}

/** Recordatorio manual desde la lista. Respeta el límite de uno por cliente por día. */
export function sendReminderNow(trainerId: string, clientId: string): Reminder {
  void trainerId;
  void clientId;
  return notImplemented();
}

export interface DailyJobResult {
  ranOn: ISODate;
  remindersSent: number;
  skipped: number;
}

/** Cron diario: arma pendientes de TODOS los entrenadores y manda los recordatorios que tocan. */
export function runDailyJob(): Promise<DailyJobResult> {
  return notImplemented();
}

/** Bandeja simulada de WhatsApp (todos los mensajes salientes), más recientes primero. */
export function listOutbox(): Reminder[] {
  return notImplemented();
}

// ---------- Pagos ----------

export function listPayments(trainerId: string, clientId?: string): Payment[] {
  void trainerId;
  void clientId;
  return notImplemented();
}

/** Pagos con status "pending_confirmation" (SINPE manual por confirmar). */
export function listAwaitingConfirmation(trainerId: string): Payment[] {
  void trainerId;
  return notImplemented();
}

/** Total cobrado (status paid) en el mes YYYY-MM, por fecha de confirmación. */
export function monthTotal(trainerId: string, month: string): Colones {
  void trainerId;
  void month;
  return notImplemented();
}

/** El entrenador confirma un SINPE manual: marca pagado y extiende cobertura. */
export function confirmManualPayment(trainerId: string, paymentId: string): Payment {
  void trainerId;
  void paymentId;
  return notImplemented();
}

/** El entrenador rechaza un SINPE manual (no le llegó). */
export function rejectManualPayment(trainerId: string, paymentId: string): Payment {
  void trainerId;
  void paymentId;
  return notImplemented();
}

/** CSV del mes YYYY-MM: fecha, cliente, monto, método, referencia, comisiones. */
export function monthlyReportCsv(trainerId: string, month: string): string {
  void trainerId;
  void month;
  return notImplemented();
}

// ---------- Enlace del cliente (/c/[token]) ----------

export interface ClientPortalView {
  trainer: Trainer;
  client: Client;
  plan: Plan;
  status: ClientStatus;
  amountDueCRC: Colones;
  /** Métodos que el cliente puede usar según el plan del entrenador. */
  availableMethods: PaymentMethod[];
  payments: Payment[];
}

export function getClientPortal(accessToken: string): ClientPortalView | null {
  void accessToken;
  return notImplemented();
}

/** El cliente reporta un SINPE al número del entrenador. Crea Payment pending_confirmation. */
export function submitManualSinpe(accessToken: string, reference: string): Payment {
  void accessToken;
  void reference;
  return notImplemented();
}

/** El cliente inicia pago con tarjeta o SINPE vía pasarela. Devuelve la URL del checkout. */
export function startGatewayCheckout(
  accessToken: string,
  method: "card" | "sinpe",
): Promise<{ checkoutUrl: string }> {
  void accessToken;
  void method;
  return notImplemented();
}

// ---------- Pasarela simulada (/mock-gateway/checkout/[sessionId]) ----------

export interface MockCheckoutView {
  sessionId: string;
  trainerName: string;
  clientName: string;
  amountCRC: Colones;
  method: "card" | "sinpe";
  returnUrl: string;
  status: "open" | "completed" | "failed";
}

export function getMockCheckout(sessionId: string): MockCheckoutView | null {
  void sessionId;
  return notImplemented();
}

/**
 * Simula que la pasarela procesa el pago y ENVÍA el webhook firmado a /api/webhooks/payments
 * (por HTTP real a baseUrl, para ejercitar la verificación de firma e idempotencia).
 * outcome "fail" simula tarjeta rechazada.
 */
export function completeMockCheckout(
  sessionId: string,
  outcome: "succeed" | "fail",
  baseUrl: string,
): Promise<MockCheckoutView> {
  void sessionId;
  void outcome;
  void baseUrl;
  return notImplemented();
}
