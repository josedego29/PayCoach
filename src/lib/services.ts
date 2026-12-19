// Fachada de servicios: lo ÚNICO que la UI (páginas, server actions) importa de src/lib.
// Contrato fijado por el agente de decisiones. El agente de backend implementa los cuerpos;
// el agente de UI programa contra estas firmas. No cambiar firmas sin acordarlo.
//
// Toda función que recibe trainerId filtra por él: simula el Row Level Security de Supabase.
// Un entrenador nunca puede leer ni tocar datos de otro.

import {
  FREE_TIER_CLIENT_LIMIT,
  type Client,
  type ClientStatus,
  type Colones,
  type ISODate,
  type Payment,
  type PaymentMethod,
  type PendingItem,
  type Plan,
  type PlanKind,
  type Reminder,
  type Trainer,
  AgendaItem,
  ClientSettings,
  Measurement,
  MonthTotal,
  Routine,
  LibraryExercise,
  MuscleGroup,
  RoutineInput,
  RoutineExerciseInput,
  ExerciseVideo,
} from "@/lib/domain/types";
import {
  automaticReminderFor,
  buildCsv,
  clientStatus,
  crDate,
  daysOverdue,
  addDays,
  isValidMonth,
  manualReminderKind,
  monthOf,
  normalizeSinpeReference,
  normalizeWhatsapp,
  computeFees,
  changePct,
  crMinutes,
  nextSlotOccurrence,
  previousMonthRange,
  sessionEnd,
  slotTiming,
  weekdayOf,
  addMonths,
} from "@/lib/domain/logic";
import { equipmentOptions, findExercise, searchLibrary } from "@/lib/exercises/library";
import { getMessageSender } from "@/lib/messaging/sender";
import { reminderBody } from "@/lib/messaging/templates";
import { getPaymentProvider, signPayload } from "@/lib/payments/mock-gateway";
import { MOCK_SIGNATURE_HEADER, type WebhookEvent } from "@/lib/payments/types";
import { processWebhookEvent } from "@/lib/payments/webhook";
import { clientLinkHref, parseYouTubeId } from "@/lib/format";
import {
  buildPrescription,
  applyPaidCoverage,
  CLIENT_KEY,
  defaultSettingsFor,
  nowDate,
  slotsOf,
  clientByToken,
  clientOf,
  clientsOf,
  commit,
  db,
  newId,
  nowISO,
  paymentOf,
  paymentsOf,
  periodRemindersOf,
  planOf,
  plansOf,
  remindersOf,
  resetStore,
  getStorage,
  storeVersion,
  subscribeStore,
  TRAINER_KEY,
  todayCR,
} from "@/lib/store/store";

const GATEWAY_METHODS: PaymentMethod[] = ["card", "sinpe_gateway", "sinpe_manual"];

function methodsFor(trainer: Trainer): PaymentMethod[] {
  return trainer.tier === "paid" ? GATEWAY_METHODS : ["sinpe_manual"];
}

function requireTrainer(trainerId: string): Trainer {
  const trainer = getTrainer(trainerId);
  if (!trainer) throw new Error("Entrenador no encontrado.");
  return trainer;
}

function withStatus(client: Client, today: ISODate): ClientWithStatus | null {
  const plan = planOf(client.trainerId, client.planId);
  if (!plan) return null;
  return { client, plan, status: clientStatus(client, plan, today) };
}

// ---------- Estado en el dispositivo (versión estática) ----------
// Todo corre en el navegador: el estado se guarda en localStorage (clave "paycoach-demo-v2")
// y se carga al primer acceso. En el servidor (prerender del export estático) no hay
// localStorage: se usa la semilla en memoria y la UI no muestra datos hasta montar.

/** Suscribe a cambios del estado (para useSyncExternalStore). Devuelve la función para desuscribirse. */
export function subscribe(listener: () => void): () => void {
  return subscribeStore(listener);
}

/** Número que cambia en cada mutación del estado (snapshot para useSyncExternalStore). */
export function getStoreVersion(): number {
  return storeVersion();
}

/** Entrenador activo en este dispositivo (reemplaza la cookie demo_trainer), o null. */
export function getActiveTrainerId(): string | null {
  try {
    return getStorage()?.getItem(TRAINER_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Lanza Error si el id no existe. null cierra la sesión del demo. */
export function setActiveTrainer(trainerId: string | null): void {
  if (trainerId !== null) requireTrainer(trainerId);
  const storage = getStorage();
  try {
    if (trainerId === null) storage?.removeItem(TRAINER_KEY);
    else storage?.setItem(TRAINER_KEY, trainerId);
  } catch {
    // ignorar: el demo sigue sin persistir el entrenador
  }
  commit();
}

// ---------- Reloj de la demo ----------

/** Hoy en Costa Rica (America/Costa_Rica), con el desfase de días de la demo aplicado. */
export function today(): ISODate {
  return todayCR();
}

/** Avanza el reloj de la demo N días (para mostrar vencimientos y recordatorios). */
export function advanceDemoClock(days: number): ISODate {
  if (!Number.isInteger(days)) throw new Error("La cantidad de días debe ser un número entero.");
  db().clockOffsetDays += days;
  commit();
  return todayCR();
}

/** Vuelve a los datos semilla y reloj real. */
export function resetDemo(): void {
  resetStore();
}

// ---------- Entrenadores ----------

export function listTrainers(): Trainer[] {
  return db().trainers;
}

export function getTrainer(trainerId: string): Trainer | null {
  return db().trainers.find((t) => t.id === trainerId) ?? null;
}

// ---------- Planes ----------

export function listPlans(trainerId: string): Plan[] {
  return plansOf(trainerId);
}

export interface CreatePlanInput {
  name: string;
  kind: PlanKind;
  priceCRC: Colones;
  sessionCount: number | null;
}

/** Lanza Error con mensaje en español si los datos no son válidos. */
export function createPlan(trainerId: string, input: CreatePlanInput): Plan {
  requireTrainer(trainerId);
  const name = input.name?.trim();
  if (!name) throw new Error("Ponele un nombre al plan.");
  if (input.kind !== "monthly" && input.kind !== "sessions") throw new Error("Tipo de plan inválido.");
  if (!Number.isInteger(input.priceCRC) || input.priceCRC <= 0) {
    throw new Error("El precio debe ser un monto en colones mayor a cero.");
  }
  if (input.kind === "sessions" && (!Number.isInteger(input.sessionCount) || (input.sessionCount ?? 0) <= 0)) {
    throw new Error("Indicá cuántas sesiones incluye el paquete.");
  }
  const plan: Plan = {
    id: newId("plan"),
    trainerId,
    name,
    kind: input.kind,
    priceCRC: input.priceCRC,
    sessionCount: input.kind === "sessions" ? input.sessionCount : null,
  };
  db().plans.push(plan);
  commit();
  return plan;
}

// ---------- Clientes ----------

export interface ClientWithStatus {
  client: Client;
  plan: Plan;
  status: ClientStatus;
}

export function listClients(trainerId: string): ClientWithStatus[] {
  const t = todayCR();
  return clientsOf(trainerId)
    .map((c) => withStatus(c, t))
    .filter((x): x is ClientWithStatus => x !== null);
}

export function getClient(trainerId: string, clientId: string): ClientWithStatus | null {
  const client = clientOf(trainerId, clientId);
  return client ? withStatus(client, todayCR()) : null;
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
  const trainer = requireTrainer(trainerId);
  const name = input.name?.trim();
  if (!name) throw new Error("Ponele el nombre al cliente.");
  const whatsapp = normalizeWhatsapp(input.whatsapp ?? "");
  if (!whatsapp) throw new Error("El WhatsApp no es válido. Usá 8 dígitos, por ejemplo 8888-7777.");
  const plan = planOf(trainerId, input.planId);
  if (!plan) throw new Error("El plan elegido no existe.");
  if (!GATEWAY_METHODS.includes(input.preferredMethod)) throw new Error("Método de pago inválido.");
  if (!methodsFor(trainer).includes(input.preferredMethod)) {
    throw new Error("El plan gratis solo permite SINPE manual. Pasate al plan pagado para cobrar con tarjeta o SINPE automático.");
  }
  if (trainer.tier === "free" && clientsOf(trainerId).length >= FREE_TIER_CLIENT_LIMIT) {
    throw new Error(`El plan gratis permite hasta ${FREE_TIER_CLIENT_LIMIT} clientes. Pasate al plan pagado para agregar más.`);
  }
  const id = newId("client");
  const client: Client = {
    id,
    trainerId,
    name,
    whatsapp,
    planId: plan.id,
    accessToken: crypto.randomUUID(),
    preferredMethod: input.preferredMethod,
    paidThrough: null,
    sessionsRemaining: plan.kind === "sessions" ? 0 : null,
    gatewayCustomerId: input.preferredMethod === "sinpe_manual" ? null : `cus_mock_${id}`,
    gatewaySubscriptionId: null,
    createdAt: nowISO(),
  };
  db().clients.push(client);
  db().clientSettings.push(defaultSettingsFor(client));
  commit();
  return client;
}

/** Descuenta una sesión (planes de sesiones). Lanza Error si no quedan. */
export function recordSession(trainerId: string, clientId: string): Client {
  const found = getClient(trainerId, clientId);
  if (!found) throw new Error("Cliente no encontrado.");
  if (found.plan.kind !== "sessions") throw new Error("Este cliente tiene mensualidad, no paquete de sesiones.");
  const left = found.client.sessionsRemaining ?? 0;
  if (left <= 0) throw new Error("Este cliente no tiene sesiones disponibles.");
  found.client.sessionsRemaining = left - 1;
  commit();
  return found.client;
}

// ---------- Pendientes y recordatorios ----------

/** Vencidos primero (más días de atraso arriba), luego por vencer. */
export function listPending(trainerId: string): PendingItem[] {
  const t = todayCR();
  const items: PendingItem[] = [];
  for (const { client, plan, status } of listClients(trainerId)) {
    if (status === "al_dia") continue;
    const reminders = remindersOf(trainerId, client.id);
    items.push({
      client,
      plan,
      status,
      daysOverdue: daysOverdue(client, plan, t),
      amountDueCRC: plan.priceCRC,
      lastReminder: reminders.length ? reminders[reminders.length - 1] : null,
    });
  }
  const rank = (i: PendingItem) => (i.status === "vencido" ? 0 : 1);
  return items.sort((a, b) => rank(a) - rank(b) || (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0));
}

function sentToday(trainerId: string, clientId: string, t: ISODate): boolean {
  return remindersOf(trainerId, clientId).some((r) => r.sentOn === t);
}

function dispatchReminder(client: Client, plan: Plan, trainer: Trainer, kind: Reminder["kind"], automatic: boolean, t: ISODate) {
  return getMessageSender().send({
    trainerId: trainer.id,
    clientId: client.id,
    kind,
    to: client.whatsapp,
    body: reminderBody({ kind, client, plan, trainer }),
    sentOn: t,
    automatic,
  });
}

/** Recordatorio manual desde la lista. Respeta el límite de uno por cliente por día. */
export function sendReminderNow(trainerId: string, clientId: string): Reminder {
  const trainer = requireTrainer(trainerId);
  const found = getClient(trainerId, clientId);
  if (!found) throw new Error("Cliente no encontrado.");
  const t = todayCR();
  const kind = manualReminderKind({ today: t, plan: found.plan, client: found.client });
  if (!kind) throw new Error("Este cliente está al día, no hace falta recordarle.");
  if (sentToday(trainerId, clientId, t)) throw new Error("Ya le mandaste un recordatorio a este cliente hoy.");
  const reminder = dispatchReminder(found.client, found.plan, trainer, kind, false, t);
  commit();
  return reminder;
}

export interface DailyJobResult {
  ranOn: ISODate;
  remindersSent: number;
  skipped: number;
}

/** Cron diario: arma pendientes de TODOS los entrenadores y manda los recordatorios que tocan. */
export async function runDailyJob(): Promise<DailyJobResult> {
  const t = todayCR();
  let remindersSent = 0;
  let skipped = 0;
  for (const trainer of listTrainers()) {
    for (const { client, plan, status } of listClients(trainer.id)) {
      if (status === "al_dia") continue;
      const kind = automaticReminderFor({
        today: t,
        plan,
        client,
        periodReminders: periodRemindersOf(trainer.id, client.id),
        sentToday: sentToday(trainer.id, client.id, t),
      });
      if (!kind) {
        skipped++;
        continue;
      }
      dispatchReminder(client, plan, trainer, kind, true, t);
      remindersSent++;
    }
  }
  if (remindersSent > 0) commit();
  return { ranOn: t, remindersSent, skipped };
}

/** Bandeja simulada de WhatsApp (todos los mensajes salientes), más recientes primero. */
export function listOutbox(): Reminder[] {
  return [...db().reminders].reverse();
}

// ---------- Pagos ----------

export function listPayments(trainerId: string, clientId?: string): Payment[] {
  return paymentsOf(trainerId)
    .filter((p) => !clientId || p.clientId === clientId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Pagos con status "pending_confirmation" (SINPE manual por confirmar). */
export function listAwaitingConfirmation(trainerId: string): Payment[] {
  return paymentsOf(trainerId).filter((p) => p.status === "pending_confirmation");
}

/** Total cobrado (status paid) en el mes YYYY-MM, por fecha de confirmación. */
export function monthTotal(trainerId: string, month: string): Colones {
  return paidInMonth(trainerId, month).reduce((sum, p) => sum + p.amountCRC, 0);
}

function paidInMonth(trainerId: string, month: string): Payment[] {
  return paymentsOf(trainerId)
    .filter((p) => p.status === "paid" && p.confirmedAt !== null && monthOf(crDate(p.confirmedAt)) === month)
    .sort((a, b) => (a.confirmedAt ?? "").localeCompare(b.confirmedAt ?? ""));
}

function pendingManual(trainerId: string, paymentId: string): Payment {
  const payment = paymentOf(trainerId, paymentId);
  if (!payment) throw new Error("Pago no encontrado.");
  if (payment.method !== "sinpe_manual" || payment.status !== "pending_confirmation") {
    throw new Error("Este pago ya no está pendiente de confirmación.");
  }
  return payment;
}

/** El entrenador confirma un SINPE manual: marca pagado y extiende cobertura. */
export function confirmManualPayment(trainerId: string, paymentId: string): Payment {
  const payment = pendingManual(trainerId, paymentId);
  applyPaidCoverage(trainerId, payment.clientId);
  payment.status = "paid";
  payment.confirmedAt = nowISO();
  commit();
  return payment;
}

/** El entrenador rechaza un SINPE manual (no le llegó). */
export function rejectManualPayment(trainerId: string, paymentId: string): Payment {
  const payment = pendingManual(trainerId, paymentId);
  payment.status = "failed";
  commit();
  return payment;
}

/** CSV del mes YYYY-MM: fecha, cliente, monto, método, referencia, comisiones. */
export function monthlyReportCsv(trainerId: string, month: string): string {
  if (!isValidMonth(month)) throw new Error("El mes debe tener el formato AAAA-MM.");
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));
  return buildCsv(paidInMonth(trainerId, month).map((payment) => ({ payment, clientName: names.get(payment.clientId) ?? "" })));
}

// ---------- Enlace del cliente (/c/[token]) ----------

export interface ClientPortalView {
  trainer: Trainer;
  client: Client;
  plan: Plan;
  status: ClientStatus;
  amountDueCRC: Colones;
  /**
   * Métodos que el cliente puede usar según el plan del entrenador.
   * VACÍO mientras haya un pago pendingConfirmation: no se ofrece pagar dos veces.
   */
  availableMethods: PaymentMethod[];
  /** SINPE manual reportado y aún sin confirmar por el entrenador, o null. */
  pendingPayment: Payment | null;
  payments: Payment[];
  /**
   * Próxima fecha de pago: plan mensual → día siguiente a paidThrough (o hoy si nunca pagó);
   * plan de sesiones → null (la UI muestra sessionsRemaining).
   */
  nextPaymentDate: ISODate | null;
  /** Próxima sesión agendada desde ahora (reloj del demo), o null. */
  nextSession: { date: ISODate; start: string; location: string } | null;
}

export function getClientPortal(accessToken: string): ClientPortalView | null {
  const client = accessToken ? clientByToken(accessToken) : undefined;
  if (!client) return null;
  const trainer = getTrainer(client.trainerId);
  const found = withStatus(client, todayCR());
  if (!trainer || !found) return null;
  const payments = listPayments(trainer.id, client.id);
  const pendingPayment = payments.find((p) => p.status === "pending_confirmation") ?? null;
  return {
    trainer,
    client,
    plan: found.plan,
    status: found.status,
    amountDueCRC: found.plan.priceCRC,
    availableMethods: pendingPayment ? [] : methodsFor(trainer),
    pendingPayment,
    payments,
    nextPaymentDate:
      found.plan.kind === "monthly" ? (client.paidThrough ? addDays(client.paidThrough, 1) : todayCR()) : null,
    nextSession: nextSlotOccurrence(
      db().scheduleSlots.filter((x) => x.clientId === client.id),
      todayCR(),
      crMinutes(nowDate()),
    ),
  };
}

/** El cliente reporta un SINPE al número del entrenador. Crea Payment pending_confirmation. */
export function submitManualSinpe(accessToken: string, reference: string): Payment {
  const portal = getClientPortal(accessToken);
  if (!portal) throw new Error("Este enlace no es válido.");
  const ref = normalizeSinpeReference(reference ?? "");
  if (!ref) throw new Error("La referencia debe tener entre 6 y 30 letras o números.");
  const mine = paymentsOf(portal.trainer.id);
  if (mine.some((p) => p.status !== "failed" && p.method === "sinpe_manual" && p.reference.toLowerCase() === ref.toLowerCase())) {
    throw new Error("Esa referencia ya fue usada. Revisá el comprobante de tu SINPE.");
  }
  if (mine.some((p) => p.clientId === portal.client.id && p.status === "pending_confirmation")) {
    throw new Error("Ya tenés un pago esperando confirmación de tu entrenador.");
  }
  const payment: Payment = {
    id: newId("pay"),
    trainerId: portal.trainer.id,
    clientId: portal.client.id,
    amountCRC: portal.amountDueCRC,
    method: "sinpe_manual",
    status: "pending_confirmation",
    reference: ref,
    fees: null,
    createdAt: nowISO(),
    confirmedAt: null,
  };
  db().payments.push(payment);
  commit();
  return payment;
}

/** El cliente inicia pago con tarjeta o SINPE vía pasarela. Devuelve la URL del checkout. */
export async function startGatewayCheckout(
  accessToken: string,
  method: "card" | "sinpe",
): Promise<{ checkoutUrl: string }> {
  const portal = getClientPortal(accessToken);
  if (!portal) throw new Error("Este enlace no es válido.");
  if (method !== "card" && method !== "sinpe") throw new Error("Método de pago inválido.");
  if (portal.pendingPayment) throw new Error("Ya tenés un pago por confirmar. Esperá a que tu entrenador lo revise.");
  const { trainer, client, plan } = portal;
  if (trainer.tier !== "paid" || !trainer.merchantAccountId) {
    throw new Error("Tu entrenador no tiene activado el pago con tarjeta ni SINPE automático. Pagá por SINPE manual.");
  }
  const provider = getPaymentProvider();
  if (!client.gatewayCustomerId || (method === "card" && plan.kind === "monthly" && !client.gatewaySubscriptionId)) {
    const sub = await provider.createSubscription({ trainer, client, plan });
    client.gatewayCustomerId = sub.customerId;
    if (method === "card" && plan.kind === "monthly") client.gatewaySubscriptionId = sub.subscriptionId;
  }
  commit();
  const session = await provider.createCheckout({
    trainer,
    client,
    amountCRC: portal.amountDueCRC,
    method,
    description: `${plan.name} - ${trainer.name}`,
    returnUrl: clientLinkHref(client.accessToken),
  });
  return { checkoutUrl: session.checkoutUrl };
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
  const s = db().checkoutSessions.get(sessionId);
  if (!s) return null;
  const trainer = getTrainer(s.trainerId);
  const client = clientOf(s.trainerId, s.clientId);
  if (!trainer || !client) return null;
  return {
    sessionId: s.sessionId,
    trainerName: trainer.name,
    clientName: client.name,
    amountCRC: s.amountCRC,
    method: s.method,
    returnUrl: s.returnUrl,
    status: s.status,
  };
}

/**
 * Simula que la pasarela procesa el pago y ENVÍA el webhook firmado a /api/webhooks/payments
 * (en la versión estática no hay servidor: firma el evento y lo pasa por
 * provider.verifyWebhook + processWebhookEvent en el mismo proceso, para seguir
 * ejercitando verificación de firma e idempotencia).
 * outcome "fail" simula tarjeta rechazada.
 */
export async function completeMockCheckout(
  sessionId: string,
  outcome: "succeed" | "fail",
): Promise<MockCheckoutView> {
  const provider = getPaymentProvider();
  const session = db().checkoutSessions.get(sessionId);
  if (!session) throw new Error("La sesión de pago no existe.");
  const view = getMockCheckout(sessionId);
  if (!view) throw new Error("La sesión de pago no existe.");
  if (session.status !== "open") return view;

  const fees = computeFees(session.amountCRC);
  const event: WebhookEvent = {
    id: `evt_${crypto.randomUUID()}`,
    type: outcome === "succeed" ? "payment.succeeded" : "payment.failed",
    data: {
      sessionId,
      merchantAccountId: session.merchantAccountId,
      clientId: session.clientId,
      amountCRC: session.amountCRC,
      method: session.method,
      reference:
        session.method === "card"
          ? `ch_mock_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`
          : `SINPE${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
      gatewayFeeCRC: fees.gatewayFeeCRC,
      platformFeeCRC: fees.platformFeeCRC,
    },
  };
  const rawBody = JSON.stringify(event);
  const headers = new Headers({ [MOCK_SIGNATURE_HEADER]: await signPayload(rawBody) });
  const verified = await provider.verifyWebhook(rawBody, headers);
  processWebhookEvent(verified);
  return getMockCheckout(sessionId) ?? view;
}

// ---------- v3: portada coach/cliente, panel del coach y portal del cliente ----------
// Datos simulados (agenda, rutinas, medidas).

/** Clientes de ejemplo para "Soy cliente" en la portada (de ambos entrenadores). */
export interface DemoClientOption {
  accessToken: string;
  clientName: string;
  trainerName: string;
  status: ClientStatus;
}

export function listDemoClients(): DemoClientOption[] {
  const t = todayCR();
  const out: DemoClientOption[] = [];
  for (const trainer of listTrainers()) {
    for (const c of clientsOf(trainer.id)) {
      const found = withStatus(c, t);
      if (found) out.push({ accessToken: c.accessToken, clientName: c.name, trainerName: trainer.name, status: found.status });
    }
  }
  return out;
}

/** Cliente activo en este dispositivo para el portal (token), o null. Igual que setActiveTrainer. */
export function getActiveClientToken(): string | null {
  try {
    const token = getStorage()?.getItem(CLIENT_KEY) ?? null;
    return token && clientByToken(token) ? token : null;
  } catch {
    return null;
  }
}

/** Lanza Error si el token no existe. null cierra la sesión del cliente. */
export function setActiveClientToken(accessToken: string | null): void {
  if (accessToken !== null && !clientByToken(accessToken)) throw new Error("Este enlace no es válido.");
  const storage = getStorage();
  try {
    if (accessToken === null) storage?.removeItem(CLIENT_KEY);
    else storage?.setItem(CLIENT_KEY, accessToken);
  } catch {
    // ignorar: el demo sigue sin persistir el cliente
  }
  commit();
}

/** Agenda de hoy (reloj del demo) del entrenador, ordenada por hora. */
export function listTodayAgenda(trainerId: string): AgendaItem[] {
  const t = todayCR();
  const weekday = weekdayOf(t);
  const nowMin = crMinutes(nowDate());
  const items: AgendaItem[] = [];
  for (const slot of slotsOf(trainerId)) {
    if (slot.weekday !== weekday) continue;
    const found = getClient(trainerId, slot.clientId);
    if (!found) continue;
    items.push({
      slot,
      client: found.client,
      status: found.status,
      end: sessionEnd(slot.start, slot.durationMin),
      timing: slotTiming(slot.start, slot.durationMin, nowMin),
    });
  }
  return items.sort((a, b) => a.slot.start.localeCompare(b.slot.start) || a.client.name.localeCompare(b.client.name));
}

/** Totales cobrados de los últimos `months` meses (incluido el actual), del más viejo al actual. */
export function listMonthTotals(trainerId: string, months: number): MonthTotal[] {
  if (!Number.isInteger(months) || months < 1) throw new Error("La cantidad de meses debe ser un entero mayor a cero.");
  const current = `${todayCR().slice(0, 7)}-01`;
  const out: MonthTotal[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(current, -i).slice(0, 7);
    out.push({ month, totalCRC: monthTotal(trainerId, month) });
  }
  return out;
}

export interface DashboardSummary {
  monthTotalCRC: Colones;
  /** Total del mes anterior completo. */
  previousMonthTotalCRC: Colones;
  /**
   * Cambio vs. el mes anterior a la MISMA altura del mes (día 1 a hoy en ambos), en %,
   * redondeado a 1 decimal. null si el mes anterior fue 0.
   */
  changePct: number | null;
  /** Porcentaje de clientes al día (0–100, entero). */
  collectionRatePct: number;
  activeClients: number;
  /** Suma de lo adeudado por clientes vencidos. */
  overdueCRC: Colones;
}

export function getDashboardSummary(trainerId: string): DashboardSummary {
  const t = todayCR();
  const month = t.slice(0, 7);
  const prevRange = previousMonthRange(t);
  const paid = paymentsOf(trainerId).filter((p) => p.status === "paid" && p.confirmedAt !== null);
  const sumRange = (from: string, to: string) =>
    paid
      .filter((p) => {
        const d = crDate(p.confirmedAt as string);
        return d >= from && d <= to;
      })
      .reduce((sum, p) => sum + p.amountCRC, 0);
  const monthTotalCRC = monthTotal(trainerId, month);
  const upToToday = sumRange(`${month}-01`, t);
  const prevUpToSameDay = sumRange(prevRange.from, prevRange.to);
  const clients = listClients(trainerId);
  const upToDate = clients.filter((c) => c.status === "al_dia").length;
  return {
    monthTotalCRC,
    previousMonthTotalCRC: monthTotal(trainerId, prevRange.from.slice(0, 7)),
    changePct: changePct(upToToday, prevUpToSameDay),
    collectionRatePct: clients.length ? Math.round((upToDate / clients.length) * 100) : 0,
    activeClients: clients.length,
    overdueCRC: clients.filter((c) => c.status === "vencido").reduce((sum, c) => sum + c.plan.priceCRC, 0),
  };
}

function clientByTokenOrThrow(accessToken: string): Client {
  const client = accessToken ? clientByToken(accessToken) : undefined;
  if (!client) throw new Error("Este enlace no es válido.");
  return client;
}

export function listRoutines(accessToken: string): Routine[] {
  const client = clientByTokenOrThrow(accessToken);
  return db().routines.filter((r) => r.trainerId === client.trainerId && r.clientId === client.id);
}

/** Medidas del cliente, de la más vieja a la más reciente. */
export function listMeasurements(accessToken: string): Measurement[] {
  const client = clientByTokenOrThrow(accessToken);
  return db()
    .measurements.filter((m) => m.clientId === client.id)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function getClientSettings(accessToken: string): ClientSettings {
  const client = clientByTokenOrThrow(accessToken);
  return db().clientSettings.find((s) => s.clientId === client.id) ?? defaultSettingsFor(client);
}

/**
 * Guarda ajustes. preferredMethod debe estar entre los métodos permitidos por el plan del
 * entrenador (si no, Error en español). Cambiar preferredMethod actualiza también el Client.
 */
export function updateClientSettings(
  accessToken: string,
  patch: Partial<Omit<ClientSettings, "clientId">>,
): ClientSettings {
  const client = clientByTokenOrThrow(accessToken);
  const trainer = requireTrainer(client.trainerId);
  if (patch.preferredMethod !== undefined && !methodsFor(trainer).includes(patch.preferredMethod)) {
    throw new Error("Tu entrenador no ofrece ese método de pago. Elegí otro.");
  }
  for (const key of ["paymentReminders", "sessionReminders"] as const) {
    if (patch[key] !== undefined && typeof patch[key] !== "boolean") throw new Error("Ajuste inválido.");
  }
  let settings = db().clientSettings.find((s) => s.clientId === client.id);
  if (!settings) {
    settings = defaultSettingsFor(client);
    db().clientSettings.push(settings);
  }
  if (patch.paymentReminders !== undefined) settings.paymentReminders = patch.paymentReminders;
  if (patch.sessionReminders !== undefined) settings.sessionReminders = patch.sessionReminders;
  if (patch.preferredMethod !== undefined) {
    settings.preferredMethod = patch.preferredMethod;
    client.preferredMethod = patch.preferredMethod;
  }
  commit();
  return settings;
}

// ---------- v4: biblioteca de ejercicios y rutinas del coach ----------

export interface ExerciseFilter {
  /** Búsqueda sin acentos ni mayúsculas en nameEs y nameEn. */
  query?: string;
  muscle?: MuscleGroup;
  equipment?: string;
}

/** Biblioteca filtrada, ordenada por nombre en español. */
export function listExerciseLibrary(filter?: ExerciseFilter): LibraryExercise[] {
  return searchLibrary(filter ?? {});
}

export function getLibraryExercise(exerciseId: string): LibraryExercise | null {
  return findExercise(exerciseId);
}

/** Equipos distintos presentes en la biblioteca (para el filtro). */
export function listEquipmentOptions(): string[] {
  return equipmentOptions();
}

/** Rutinas de un cliente vistas por su coach. null-safe: [] si el cliente no es del coach. */
export function listClientRoutines(trainerId: string, clientId: string): Routine[] {
  if (!clientOf(trainerId, clientId)) return [];
  return db().routines.filter((r) => r.trainerId === trainerId && r.clientId === clientId);
}

function validateRoutineInput(input: RoutineInput): void {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 60) throw new Error("El nombre de la rutina debe tener entre 1 y 60 caracteres.");
  if (!Array.isArray(input.exercises) || input.exercises.length < 1) throw new Error("Agregá al menos un ejercicio.");
  if (input.exercises.length > 20) throw new Error("Una rutina puede tener hasta 20 ejercicios.");
  if (!Array.isArray(input.weekdays) || new Set(input.weekdays).size !== input.weekdays.length) {
    throw new Error("Los días de la rutina no pueden repetirse.");
  }
  for (const e of input.exercises) {
    if (!findExercise(e.exerciseId)) throw new Error("Hay un ejercicio que no existe en la biblioteca.");
    if (!Number.isInteger(e.sets) || e.sets < 1 || e.sets > 10) throw new Error("Las series deben ser de 1 a 10.");
    const reps = typeof e.reps === "string" ? e.reps.trim() : "";
    if (reps.length < 1 || reps.length > 12) throw new Error("Indicá las repeticiones (máximo 12 caracteres).");
    if (e.restSec !== null && (!Number.isInteger(e.restSec) || e.restSec < 0 || e.restSec > 600)) {
      throw new Error("El descanso debe ser de 0 a 600 segundos.");
    }
  }
}

function normalizedExercises(input: RoutineInput): RoutineExerciseInput[] {
  return input.exercises.map((e) => {
    const note = typeof e.note === "string" ? e.note.trim() : "";
    return { exerciseId: e.exerciseId, sets: e.sets, reps: e.reps.trim(), restSec: e.restSec, note: note || null };
  });
}

function toRoutineExercises(items: RoutineExerciseInput[]): Routine["exercises"] {
  return items.map((e) => ({
    exerciseId: e.exerciseId,
    name: findExercise(e.exerciseId)?.nameEs ?? e.exerciseId,
    prescription: buildPrescription(e),
    note: e.note,
  }));
}

/**
 * Crea y asigna una rutina al cliente. Valida (Error en español): cliente del coach, nombre
 * 1–60 caracteres, al menos 1 ejercicio y máx. 20, ejercicios existentes en la biblioteca,
 * sets 1–10, reps no vacío (máx. 12 caracteres), restSec null o 0–600, weekdays sin repetidos.
 * La prescripción guardada se arma como "3 × 10" (+ " · 60 s descanso" si hay restSec).
 */
export function assignRoutine(trainerId: string, clientId: string, input: RoutineInput): Routine {
  const client = clientOf(trainerId, clientId);
  if (!client) throw new Error("Cliente no encontrado.");
  validateRoutineInput(input);
  const items = normalizedExercises(input);
  const routine: Routine = {
    id: newId("rut"),
    trainerId,
    clientId: client.id,
    name: input.name.trim(),
    weekdays: [...input.weekdays],
    exercises: toRoutineExercises(items),
  };
  // Al frente: las asignadas más nuevas salen primero.
  db().routines.unshift(routine);
  db().routineInputs[routine.id] = items;
  commit();
  return routine;
}

function routineOf(trainerId: string, routineId: string): Routine | undefined {
  return db().routines.find((r) => r.id === routineId && r.trainerId === trainerId);
}

/** Reemplaza una rutina existente del coach (mismas validaciones). */
export function updateRoutine(trainerId: string, routineId: string, input: RoutineInput): Routine {
  const routine = routineOf(trainerId, routineId);
  if (!routine) throw new Error("Rutina no encontrada.");
  validateRoutineInput(input);
  const items = normalizedExercises(input);
  routine.name = input.name.trim();
  routine.weekdays = [...input.weekdays];
  routine.exercises = toRoutineExercises(items);
  db().routineInputs[routine.id] = items;
  commit();
  return routine;
}

export function deleteRoutine(trainerId: string, routineId: string): void {
  const routine = routineOf(trainerId, routineId);
  if (!routine) throw new Error("Rutina no encontrada.");
  const state = db();
  state.routines = state.routines.filter((r) => r.id !== routineId);
  delete state.routineInputs[routineId];
  commit();
}

/** Para editar: la rutina como RoutineInput (sets/reps/descanso separados). null si no es del coach. */
export function getRoutineInput(trainerId: string, routineId: string): RoutineInput | null {
  const routine = routineOf(trainerId, routineId);
  if (!routine) return null;
  return {
    name: routine.name,
    weekdays: [...routine.weekdays],
    exercises: (db().routineInputs[routine.id] ?? []).map((e) => ({ ...e })),
  };
}

// ---------- v5: videos de YouTube por ejercicio ----------

/**
 * Video que ve este coach para un ejercicio: el que pegó el coach (si hay) o el precargado.
 */
export function getExerciseVideo(trainerId: string, exerciseId: string): ExerciseVideo | null {
  const own = db().exerciseVideos[trainerId]?.[exerciseId];
  if (own) return own;
  return findExercise(exerciseId)?.video ?? null;
}

/**
 * El coach pega un link de YouTube para un ejercicio (aplica a todas sus rutinas y clientes).
 * Usa parseYouTubeId; Error en español si no es un link de YouTube válido. url null o "" quita
 * el video del coach (vuelve al precargado). Se guarda en los datos locales del demo.
 */
export function setExerciseVideo(trainerId: string, exerciseId: string, url: string | null): ExerciseVideo | null {
  const raw = (url ?? "").trim();
  if (!raw) {
    const mine = db().exerciseVideos[trainerId];
    if (mine) delete mine[exerciseId];
    commit();
    return getExerciseVideo(trainerId, exerciseId);
  }
  const youtubeId = parseYouTubeId(raw);
  if (!youtubeId) throw new Error("Ese link no es de YouTube");
  const video: ExerciseVideo = { youtubeId, title: null, channel: "Agregado por el coach", source: "coach" };
  const all = db().exerciseVideos;
  (all[trainerId] ??= {})[exerciseId] = video;
  commit();
  return video;
}

/** Video que ve el cliente en "Cómo hacerlo": el de su coach para ese ejercicio. */
export function getExerciseVideoForClient(accessToken: string, exerciseId: string): ExerciseVideo | null {
  const client = clientByTokenOrThrow(accessToken);
  return getExerciseVideo(client.trainerId, exerciseId);
}
