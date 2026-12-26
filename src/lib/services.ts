// Fachada de servicios de Flexivo (v11): lo ÚNICO que la UI importa de src/lib (junto con
// domain/types y format). Contrato fijado por el agente de decisiones: el backend implementa
// los cuerpos, la UI programa contra estas firmas. No cambiar firmas sin acordarlo.
//
// Toda función que recibe trainerId filtra por él (simula el RLS de Supabase).
// Las funciones del cliente reciben su accessToken y solo ven sus propios datos.
// Errores: siempre `Error` con un mensaje en español, voseo, listo para mostrar en un toast.
//
// Reloj: "ahora" = reloj del dispositivo + desfase de días del modo Demo, con la hora
// opcionalmente congelada (setDemoTime) para presentar. Hora de Costa Rica.

import {
  ACCENT_PRESETS,
  MEMBERSHIP_PRICE_USD,
  MUSCLE_GROUPS,
  RESCHEDULE_CUTOFF_OPTIONS,
  TECHNIQUES,
  type AgendaEntry,
  type Attendance,
  type Client,
  type ClientPackage,
  type ClientStatus,
  type ClientSummary,
  type Colones,
  type CoachNotification,
  type DashboardSummary,
  type ExerciseVideo,
  type FavoriteRoutine,
  type FreeSlot,
  type Goal,
  type HHMM,
  type ISODate,
  type LibraryExercise,
  type MeasureKey,
  type MeasureSeries,
  type Measurement,
  type MessageKind,
  type MessageSuggestion,
  type MessageTemplate,
  type MuscleGroup,
  type NewExerciseInput,
  type PackageOffer,
  type PackageProgress,
  type Payment,
  type PaymentKind,
  type PaymentMethod,
  type Routine,
  type RoutineExerciseInput,
  type RoutineInput,
  type SentMessage,
  type Session,
  type Trainer,
  type TrainerSettings,
  type Branding,
  type Mood,
  type NewPackageOfferInput,
  type ProFeature,
  type WeightLog,
  type Membership,
  type MonthCollections,
  type RescheduleAllowance,
  type ExerciseProgress,
  type BlockedDay,
  type RecurringSlot,
  type Weekday,
} from "@/lib/domain/types";
import {
  AGENDA_FIRST_START,
  AGENDA_LAST_START,
  AGENDA_STEP_MIN,
  STATUS_ORDER,
  addDays,
  addMonths,
  buildCsv,
  changePct,
  computeFees,
  crDate,
  crInstant,
  deductedFor,
  diffDays,
  expiryFor,
  firstName,
  formatDayMonth,
  formatTime12,
  hasStarted,
  isValidDate,
  isValidMonth,
  isValidTime,
  joinList,
  milestoneFor,
  missedReason,
  monthOf,
  moodFor,
  nextPaymentDateFor,
  normalizeSinpeReference,
  normalizeWhatsapp,
  overlaps,
  previousMonth,
  sessionEnd,
  sessionWindow,
  sinpePhoneFromWhatsapp,
  timeToMinutes,
  timingsFor,
  weekdayOf,
  weekdayShort,
  type SuggestionContext,
} from "@/lib/domain/logic";
import { bankTemplates, fillTemplate, toTemplate } from "@/lib/messaging/bank";
import { buildChargeEvent, getPaymentProvider, signEvent } from "@/lib/payments/mock-gateway";
import type { ChargeInput } from "@/lib/payments/types";
import { processWebhookEvent } from "@/lib/payments/webhook";
import { parseYouTubeId } from "@/lib/format";
import {
  addStoredSession,
  allExercises,
  blockedDayOn,
  clientByToken,
  clientOf,
  clientsOf,
  commit,
  currentPackage,
  db,
  deductsFor,
  equipmentOptionsOf,
  newId,
  nowDate,
  nowISO,
  owns,
  paymentOf,
  paymentsOf,
  pendingSinpeOf,
  persist,
  progressOf,
  resolveExercise,
  resetStore,
  sessionOf,
  sessionsOf,
  settlePaid,
  storeVersion,
  subscribeStore,
  summaryOf,
  todayCR,
  toRoutine,
  withTechnique,
} from "@/lib/store/store";
import { DEMO_TRAINER_ID } from "@/lib/store/seed";
import type { StoredMembership, StoredRoutine, StoredSession } from "@/lib/store/state";
import { normalizeText } from "@/lib/exercises/library";

function fail(message: string): never {
  throw new Error(message);
}

function requireTrainer(trainerId: string): Trainer {
  if (!owns(trainerId)) fail("Entrenador no encontrado.");
  return db().trainer;
}

function requireClient(trainerId: string, clientId: string): Client {
  requireTrainer(trainerId);
  return clientOf(trainerId, clientId) ?? fail("Cliente no encontrado.");
}

function requireClientByToken(accessToken: string): Client {
  return clientByToken(accessToken) ?? fail("Este enlace no es válido.");
}

/** Data URL png/jpeg/webp en base64 y sus bytes decodificados, o null si no lo es. */
function parseImageDataUrl(dataUrl: unknown): { dataUrl: string; bytes: number } | null {
  const match = typeof dataUrl === "string" ? /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl) : null;
  if (!match || match[1].length % 4 !== 0) return null;
  const padding = match[1].endsWith("==") ? 2 : match[1].endsWith("=") ? 1 : 0;
  return { dataUrl: match[0], bytes: (match[1].length / 4) * 3 - padding };
}

/** Comprobante SINPE: hasta 300 KB decodificado; null si no subió. */
const MAX_RECEIPT_BYTES = 300 * 1024;
function validateReceipt(dataUrl: unknown): string | null {
  if (dataUrl === null || dataUrl === undefined || dataUrl === "") return null;
  const image = parseImageDataUrl(dataUrl) ?? fail("El comprobante tiene que ser una imagen PNG, JPG o WebP.");
  if (image.bytes > MAX_RECEIPT_BYTES) fail("El comprobante pesa más de 300 KB. Probá con una imagen más liviana.");
  return image.dataUrl;
}

/** Logo: hasta 150 KB decodificado. */
const MAX_LOGO_BYTES = 150 * 1024;
function validateLogo(dataUrl: unknown): string | null {
  if (dataUrl === null) return null;
  const image = parseImageDataUrl(dataUrl) ?? fail("El logo tiene que ser una imagen PNG, JPG o WebP.");
  if (image.bytes > MAX_LOGO_BYTES) fail("El logo pesa más de 150 KB. Probá con una imagen más liviana.");
  return image.dataUrl;
}

/** Valida un cambio de personalización y devuelve la personalización resultante. */
function mergeBranding(current: Branding, patch: Partial<Branding>): Branding {
  const next: Branding = { ...current };
  if (patch.logoDataUrl !== undefined) next.logoDataUrl = validateLogo(patch.logoDataUrl);
  if (patch.businessName !== undefined) {
    const value = patch.businessName === null ? "" : typeof patch.businessName === "string" ? patch.businessName.trim() : fail("Ajuste inválido.");
    if (value !== "" && (value.length < 2 || value.length > 30)) fail("El nombre del negocio debe tener entre 2 y 30 caracteres.");
    next.businessName = value || null;
  }
  if (patch.accent !== undefined) {
    if (!Object.hasOwn(ACCENT_PRESETS, patch.accent)) fail("Elegí uno de los colores disponibles.");
    next.accent = patch.accent;
  }
  if (patch.welcome !== undefined) {
    const value = patch.welcome === null ? "" : typeof patch.welcome === "string" ? patch.welcome.trim() : fail("Ajuste inválido.");
    if (value.length > 80) fail("La frase de bienvenida puede tener hasta 80 caracteres.");
    next.welcome = value || null;
  }
  return next;
}

// ---------- Estado y reloj (modo Demo) ----------

/** Suscribe a cambios del estado (para useSyncExternalStore). */
export function subscribe(listener: () => void): () => void {
  return subscribeStore(listener);
}
/** Cambia en cada mutación (snapshot para useSyncExternalStore). */
export function getStoreVersion(): number {
  return storeVersion();
}

/** Ahora (reloj de la demo). */
export function now(): Date {
  return nowDate();
}
/** Hoy en Costa Rica, con el desfase de la demo. */
export function today(): ISODate {
  return todayCR();
}
/** "Pasar el tiempo": +1, +7, +30 días. Error si no es entero positivo. */
export function advanceDemoClock(days: number): ISODate {
  if (!Number.isInteger(days) || days <= 0) fail("Indicá una cantidad de días entera y mayor a cero.");
  db().clockOffsetDays += days;
  commit();
  return todayCR();
}
/** Congela la hora del día para presentar ("07:10"), o null para usar la hora real. */
export function setDemoTime(time: HHMM | null): void {
  if (time !== null && !isValidTime(time)) fail("La hora debe tener el formato HH:MM, por ejemplo 07:10.");
  db().frozenTime = time;
  commit();
}
/** Hora congelada, o null si se usa la real. */
export function getDemoTime(): HHMM | null {
  return db().frozenTime;
}
/** Restablece los datos de ejemplo, el reloj y la hora real. */
export function resetDemo(): void {
  inFlight.clear();
  resetStore();
}

/** Modo Demo: "Simular cobro con tarjeta". Cobra con tarjeta la renovación del primer cliente vencido o pendiente que tenga tarjeta (pasa por la pasarela simulada con webhook firmado). Devuelve qué pasó para el toast, o null si no hay a quién cobrar. */
export async function demoSimulateCardCharge(): Promise<{ clientName: string; amountCRC: Colones } | null> {
  const target = demoCandidates().find((s) => s.client.cardLast4);
  if (!target) return null;
  const offer = renewalOffer(target);
  const payment = await chargeCard(target.client, "paquete", offer.id, offer.priceCRC, `Paquete de ${offer.sessions} sesiones - ${db().trainer.name}`);
  return { clientName: target.client.name, amountCRC: payment.amountCRC };
}
/** Modo Demo: "Simular SINPE recibido". Un cliente pendiente o vencido sin SINPE en curso reporta su SINPE (queda "SINPE por confirmar"). null si no hay a quién. */
export function demoSimulateSinpe(): { clientName: string; amountCRC: Colones } | null {
  const target = demoCandidates()[0];
  if (!target) return null;
  const offer = renewalOffer(target);
  const reference = uniqueSinpeReference();
  const payment = reportSinpe(target.client, offer, reference, null);
  return { clientName: target.client.name, amountCRC: payment.amountCRC };
}

function demoCandidates(): ClientSummary[] {
  return clientsOf(DEMO_TRAINER_ID)
    .map(summaryOf)
    .filter((s) => (s.status === "pendiente" || s.status === "vencido") && !pendingSinpeOf(s.client.id))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.client.name.localeCompare(b.client.name, "es"));
}

/** Oferta con la que se renueva: la de las mismas sesiones del paquete anterior, o la primera. */
function renewalOffer(summary: ClientSummary): PackageOffer {
  const offers = db().offers;
  return offers.find((o) => o.sessions === summary.pkg?.sessions) ?? offers[0] ?? fail("El coach no tiene paquetes a la venta.");
}

function uniqueSinpeReference(): string {
  const taken = new Set(db().payments.map((p) => p.reference.toLowerCase()));
  for (;;) {
    const ref = `SINPE${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;
    if (!taken.has(ref.toLowerCase())) return ref;
  }
}

// ---------- Identidad de la demo ----------

/** El coach de la demo (Andrés). "Soy coach" entra con este id. */
export function getDemoTrainerId(): string {
  return db().trainer.id;
}
/** Token del cliente activo en este dispositivo; por defecto el de Valeria Mora. */
export function getActiveClientToken(): string {
  const s = db();
  const active = s.clients.find((c) => c.id === s.activeClientId) ?? s.clients.find((c) => c.name.startsWith("Valeria")) ?? s.clients[0];
  return active?.accessToken ?? "";
}
/** Cambia el cliente que se ve en "Soy cliente" (modo Demo). Error si el token no existe. */
export function setActiveClientToken(accessToken: string): void {
  const client = requireClientByToken(accessToken);
  db().activeClientId = client.id;
  commit();
}
/** Clientes de la demo para cambiar de vista. */
export function listDemoClients(): { accessToken: string; name: string; status: ClientStatus }[] {
  return clientsOf(DEMO_TRAINER_ID).map((c) => ({ accessToken: c.accessToken, name: c.name, status: summaryOf(c).status }));
}

// ---------- Coach: perfil y ajustes ----------

export function getTrainer(trainerId: string): Trainer | null {
  return owns(trainerId) ? { ...db().trainer } : null;
}
export function getTrainerSettings(trainerId: string): TrainerSettings {
  requireTrainer(trainerId);
  return cloneSettings(db().settings);
}
const cloneSettings = (s: TrainerSettings): TrainerSettings => ({
  ...s,
  branding: { ...s.branding },
  hiddenTemplateIds: [...s.hiddenTemplateIds],
  freeSlotTimes: [...s.freeSlotTimes],
  workDays: [...s.workDays],
});

/** Actualiza ajustes. askAttendanceAfterMin: 0–120; proTrial se ignora (siempre true). Devuelve los ajustes nuevos. */
export function updateTrainerSettings(
  trainerId: string,
  patch: Partial<Omit<TrainerSettings, "trainerId">>,
): TrainerSettings {
  requireTrainer(trainerId);
  const s = db().settings;
  if (patch.askAttendanceAfterMin !== undefined) {
    const v = patch.askAttendanceAfterMin;
    if (!Number.isInteger(v) || v < 0 || v > 120) fail("Los minutos para preguntar la asistencia deben ser de 0 a 120.");
  }
  if (patch.sessionMinutes !== undefined) {
    const v = patch.sessionMinutes;
    if (!Number.isInteger(v) || v < 15 || v > 180) fail("La duración de la sesión debe ser de 15 a 180 minutos.");
  }
  if (patch.freeSlotTimes !== undefined) {
    const times = patch.freeSlotTimes;
    if (!Array.isArray(times) || times.length === 0 || !times.every((t) => typeof t === "string" && isValidTime(t))) {
      fail("Los horarios deben tener el formato HH:MM.");
    }
  }
  if (patch.workDays !== undefined) {
    const days = patch.workDays;
    if (!Array.isArray(days) || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) || new Set(days).size !== days.length) {
      fail("Los días de atención no son válidos.");
    }
  }
  for (const key of ["deductOnNoShow", "whatsappOnOverdue", "proTrial"] as const) {
    if (patch[key] !== undefined && typeof patch[key] !== "boolean") fail("Ajuste inválido.");
  }
  if (patch.clientReschedulesPerMonth !== undefined) validateRescheduleLimit(patch.clientReschedulesPerMonth);
  if (patch.rescheduleCutoffHours !== undefined) validateRescheduleCutoff(patch.rescheduleCutoffHours);
  if (patch.hiddenTemplateIds !== undefined) validateHiddenTemplates(trainerId, patch.hiddenTemplateIds);
  const branding = patch.branding !== undefined ? mergeBranding(s.branding, patch.branding) : undefined;
  if (branding) s.branding = branding;
  if (patch.askAttendanceAfterMin !== undefined) s.askAttendanceAfterMin = patch.askAttendanceAfterMin;
  if (patch.deductOnNoShow !== undefined) s.deductOnNoShow = patch.deductOnNoShow;
  if (patch.whatsappOnOverdue !== undefined) s.whatsappOnOverdue = patch.whatsappOnOverdue;
  if (patch.clientReschedulesPerMonth !== undefined) s.clientReschedulesPerMonth = patch.clientReschedulesPerMonth;
  if (patch.rescheduleCutoffHours !== undefined) s.rescheduleCutoffHours = patch.rescheduleCutoffHours;
  if (patch.hiddenTemplateIds !== undefined) s.hiddenTemplateIds = [...new Set(patch.hiddenTemplateIds)];
  if (patch.freeSlotTimes !== undefined) s.freeSlotTimes = [...new Set(patch.freeSlotTimes)].sort();
  if (patch.workDays !== undefined) s.workDays = [...patch.workDays].sort((a, b) => a - b);
  if (patch.sessionMinutes !== undefined) s.sessionMinutes = patch.sessionMinutes;
  commit();
  return cloneSettings(s);
}

// ---------- Coach: panel, agenda y asistencia ----------

function routineName(routineId: string | null): string | null {
  return routineId ? (db().routines.find((r) => r.id === routineId)?.name ?? null) : null;
}

function agendaEntries(sessions: Session[], timingPool: Session[] = sessions): AgendaEntry[] {
  const at = nowDate();
  const timings = timingsFor(timingPool, at);
  const names = new Map(db().clients.map((c) => [c.id, c.name]));
  return sessions.map((stored) => {
    const { fromRecurring, ...session } = stored as StoredSession;
    return {
      session,
      clientName: names.get(session.clientId) ?? "",
      routineName: routineName(session.routineId),
      end: sessionEnd(session.start, session.durationMin),
      timing: timings.get(session.id) ?? "later",
      needsAttendance: session.attendance === "sin_marcar" && hasStarted(session, at),
      ...(fromRecurring ? { recurring: true } : {}),
    };
  });
}

const bySessionTime = (a: Session, b: Session) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start);

export function getDashboard(trainerId: string): DashboardSummary {
  requireTrainer(trainerId);
  const month = todayCR().slice(0, 7);
  const collectedCRC = monthTotal(trainerId, month);
  const previousCRC = monthTotal(trainerId, previousMonth(month));
  return {
    month,
    collectedCRC,
    previousCRC,
    changePct: changePct(collectedCRC, previousCRC),
    agenda: listTodayAgenda(trainerId),
    suggestions: listMessageSuggestions(trainerId),
    awaitingSinpe: listAwaitingSinpe(trainerId),
    pending: listClients(trainerId).filter((c) => c.status !== "al_dia" && !pendingSinpeOf(c.client.id)),
    hasNotifications: listNotifications(trainerId).length > 0,
  };
}

/** Agenda de hoy ordenada por hora. */
export function listTodayAgenda(trainerId: string): AgendaEntry[] {
  const t = todayCR();
  const todays = sessionsOf(trainerId).filter((s) => s.date === t).sort(bySessionTime);
  return agendaEntries(todays);
}

/**
 * Marca o corrige la asistencia. Solo si la sesión ya empezó (Error si no).
 * "asistio" suma a la racha; "no_asistio" descuenta solo si el ajuste del cliente (o del
 * coach) lo indica. "sin_marcar" deshace la marca.
 */
export function markAttendance(trainerId: string, sessionId: string, attendance: Attendance): void {
  requireTrainer(trainerId);
  if (attendance !== "asistio" && attendance !== "no_asistio" && attendance !== "sin_marcar") fail("Marca de asistencia inválida.");
  const session = sessionOf(trainerId, sessionId) ?? fail("Sesión no encontrada.");
  if (!hasStarted(session, nowDate())) fail("Esa sesión todavía no empieza.");
  const client = clientOf(trainerId, session.clientId) ?? fail("Cliente no encontrado.");
  session.attendance = attendance;
  session.deducted = deductedFor(attendance, deductsFor(client));
  commit();
}

// ---------- Coach: clientes ----------

export type ClientFilter = ClientStatus | "todos";

/** Clientes del coach (ordenados como el diseño: al día, luego pendientes, luego vencidos; por nombre). */
export function listClients(trainerId: string, filter?: ClientFilter): ClientSummary[] {
  return clientsOf(trainerId)
    .map(summaryOf)
    .filter((s) => !filter || filter === "todos" || s.status === filter)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.client.name.localeCompare(b.client.name, "es"));
}
/** Conteos para los chips de filtro. */
export function countClients(trainerId: string): Record<ClientFilter, number> {
  const all = listClients(trainerId);
  return {
    todos: all.length,
    al_dia: all.filter((s) => s.status === "al_dia").length,
    pendiente: all.filter((s) => s.status === "pendiente").length,
    vencido: all.filter((s) => s.status === "vencido").length,
  };
}
export function getClientSummary(trainerId: string, clientId: string): ClientSummary | null {
  const client = clientOf(trainerId, clientId);
  return client ? summaryOf(client) : null;
}

export interface CreateClientInput {
  name: string;
  /** Se normaliza a E.164 (+506…). */
  whatsapp: string;
  goal: Goal;
  /** Paquete inicial; se registra como pagado con el método indicado. */
  offerId: string;
  method: PaymentMethod;
}
/** Error si nombre vacío, WhatsApp inválido u oferta inexistente. */
export function createClient(trainerId: string, input: CreateClientInput): Client {
  const trainer = requireTrainer(trainerId);
  const name = input.name?.trim();
  if (!name) fail("Ponele el nombre al cliente.");
  const whatsapp = normalizeWhatsapp(input.whatsapp ?? "") ?? fail("El WhatsApp no es válido. Usá 8 dígitos, por ejemplo 8888-7777.");
  const offer = db().offers.find((o) => o.id === input.offerId && o.trainerId === trainerId) ?? fail("El paquete elegido no existe.");
  if (input.method !== "card" && input.method !== "sinpe") fail("Método de pago inválido.");
  const goal: Goal = (["Bajar grasa", "Ganar músculo", "Tonificar"] as Goal[]).includes(input.goal) ? input.goal : "Tonificar";
  const s = db();
  const at = nowISO();
  const today = todayCR();
  const client: Client = {
    id: newId("client"),
    trainerId,
    name,
    whatsapp,
    accessToken: globalThis.crypto.randomUUID(),
    goal,
    preferredMethod: input.method,
    cardLast4: input.method === "card" ? "4242" : null,
    sinpePhone: sinpePhoneFromWhatsapp(whatsapp),
    paymentReminders: true,
    deductOnNoShow: null,
    createdAt: at,
  };
  const payment: Payment = {
    id: newId("pay"),
    trainerId: trainer.id,
    clientId: client.id,
    kind: "paquete",
    amountCRC: offer.priceCRC,
    method: input.method,
    status: "paid",
    reference: input.method === "card" ? `ch_mock_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 14)}` : uniqueSinpeReference(),
    receiptDataUrl: null,
    fees: input.method === "card" ? computeFees(offer.priceCRC) : null,
    createdAt: at,
    confirmedAt: at,
  };
  const pkg: ClientPackage = {
    id: newId("pkg"),
    trainerId,
    clientId: client.id,
    sessions: offer.sessions,
    perWeek: offer.perWeek,
    priceCRC: offer.priceCRC,
    extraSessions: 0,
    startDate: today,
    expiresOn: expiryFor(today, offer.weeks),
    paymentId: payment.id,
    state: "pagado",
  };
  s.clients.push(client);
  s.payments.push(payment);
  s.packages.push(pkg);
  commit();
  return client;
}
/** Ajuste por cliente "Descontar sesión si no asiste" (null = usa el del coach). */
export function setClientDeductOnNoShow(trainerId: string, clientId: string, value: boolean | null): void {
  const client = requireClient(trainerId, clientId);
  if (value !== null && typeof value !== "boolean") fail("Ajuste inválido.");
  client.deductOnNoShow = value;
  commit();
}

// ---------- Coach: pagos ----------

export function listPayments(trainerId: string, clientId?: string): Payment[] {
  return paymentsOf(trainerId)
    .filter((p) => !clientId || p.clientId === clientId)
    .map((p) => ({ ...p }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** SINPE por confirmar (con nombre del cliente). */
export function listAwaitingSinpe(trainerId: string): { payment: Payment; clientName: string }[] {
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));
  return paymentsOf(trainerId)
    .filter((p) => p.method === "sinpe" && p.status === "pending_confirmation")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((p) => ({ payment: { ...p }, clientName: names.get(p.clientId) ?? "" }));
}

function awaitingSinpePayment(trainerId: string, paymentId: string): Payment {
  requireTrainer(trainerId);
  const payment = paymentOf(trainerId, paymentId) ?? fail("Pago no encontrado.");
  if (payment.method !== "sinpe" || payment.status !== "pending_confirmation") fail("Este pago ya no está por confirmar.");
  return payment;
}

/** El coach confirma el SINPE: el pago pasa a "paid" y el paquete a "pagado". */
export function confirmSinpe(trainerId: string, paymentId: string): Payment {
  const payment = awaitingSinpePayment(trainerId, paymentId);
  settlePaid(payment, null);
  commit();
  return { ...payment };
}
/** El coach rechaza el SINPE (no llegó): pago "failed", el paquete pendiente se descarta. */
export function rejectSinpe(trainerId: string, paymentId: string): Payment {
  const payment = awaitingSinpePayment(trainerId, paymentId);
  payment.status = "failed";
  payment.receiptDataUrl = null;
  const s = db();
  s.packages = s.packages.filter((p) => !(p.paymentId === payment.id && p.state === "pendiente_sinpe"));
  commit();
  return { ...payment };
}

function paidInMonth(trainerId: string, month: string): Payment[] {
  return paymentsOf(trainerId)
    .filter((p) => p.status === "paid" && p.confirmedAt !== null && monthOf(crDate(p.confirmedAt)) === month)
    .sort((a, b) => (a.confirmedAt ?? "").localeCompare(b.confirmedAt ?? ""));
}
/** Total cobrado en un mes YYYY-MM (pagos "paid" confirmados ese mes). */
export function monthTotal(trainerId: string, month: string): Colones {
  return paidInMonth(trainerId, month).reduce((sum, p) => sum + p.amountCRC, 0);
}
/** CSV del mes para contabilidad (mismas columnas que v5, más "Tipo"). Error si el mes no es YYYY-MM. */
export function monthlyReportCsv(trainerId: string, month: string): string {
  if (!isValidMonth(month)) fail("El mes debe tener el formato AAAA-MM.");
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));
  return buildCsv(paidInMonth(trainerId, month).map((payment) => ({ payment, clientName: names.get(payment.clientId) ?? "" })));
}

// ---------- Coach: paquetes que vende ----------

export function listPackageOffers(trainerId: string): PackageOffer[] {
  return owns(trainerId) ? db().offers.filter((o) => o.trainerId === trainerId).map((o) => ({ ...o })) : [];
}
/** Precio de la sesión extra del coach. */
export function getExtraSessionPrice(trainerId: string): Colones {
  requireTrainer(trainerId);
  return db().extraSessionPriceCRC;
}
function validateOfferPatch(patch: Partial<NewPackageOfferInput>): void {
  const intIn = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  if (patch.sessions !== undefined && !intIn(patch.sessions, 1, 50)) fail("Las sesiones deben ser de 1 a 50.");
  if (patch.perWeek !== undefined && patch.perWeek !== null && !intIn(patch.perWeek, 1, 7)) fail("Las sesiones por semana deben ser de 1 a 7.");
  if (patch.weeks !== undefined && !intIn(patch.weeks, 1, 26)) fail("Las semanas de vigencia deben ser de 1 a 26.");
  if (patch.priceCRC !== undefined && !intIn(patch.priceCRC, 1_000, 2_000_000)) fail("El precio debe estar entre ₡1.000 y ₡2.000.000.");
}

/** Edita una oferta. Validaciones: sesiones 1–50, perWeek null o 1–7, semanas 1–26, precio 1.000–2.000.000. */
export function updatePackageOffer(
  trainerId: string,
  offerId: string,
  patch: Partial<Omit<PackageOffer, "id" | "trainerId">>,
): PackageOffer {
  requireTrainer(trainerId);
  const offer = db().offers.find((o) => o.id === offerId && o.trainerId === trainerId) ?? fail("Paquete no encontrado.");
  validateOfferPatch(patch);
  if (patch.sessions !== undefined) offer.sessions = patch.sessions;
  if (patch.perWeek !== undefined) offer.perWeek = patch.perWeek;
  if (patch.weeks !== undefined) offer.weeks = patch.weeks;
  if (patch.priceCRC !== undefined) offer.priceCRC = patch.priceCRC;
  commit();
  return { ...offer };
}

// ---------- Coach: mensajes ----------

/** Plantillas elegibles para una sugerencia: las que calzan con el momento primero, luego las genéricas y las propias. */
function eligibleTemplates(trainerId: string, kind: MessageKind, context: SuggestionContext): MessageTemplate[] {
  const bank = bankTemplates(kind);
  const custom = db().customTemplates.filter((t) => t.trainerId === trainerId && t.kind === kind);
  return [...bank.filter((t) => t.fit === context), ...bank.filter((t) => !t.fit), ...custom].map((t) => ({
    id: t.id,
    trainerId: t.trainerId,
    kind: t.kind,
    text: t.text,
  }));
}

interface RawSuggestion {
  clientId: string;
  clientName: string;
  kind: MessageKind;
  reason: string;
  context: SuggestionContext;
}

function rawSuggestions(trainerId: string): RawSuggestion[] {
  const t = todayCR();
  const out: RawSuggestion[] = [];
  for (const client of clientsOf(trainerId).sort((a, b) => a.name.localeCompare(b.name, "es"))) {
    const pkg = currentPackage(client.id);
    const mine = db().sessions.filter((s) => s.clientId === client.id);
    if (pkg && pkg.state === "pagado") {
      const progress = progressOf(pkg);
      const milestone = milestoneFor(progress.attended, progress.total);
      const attendedDates = mine.filter((s) => s.packageId === pkg.id && s.attendance === "asistio").map((s) => s.date).sort();
      const last = attendedDates[attendedDates.length - 1];
      if (milestone && last && diffDays(t, last) <= 2) {
        out.push({ clientId: client.id, clientName: client.name, kind: milestone.kind, reason: milestone.reason, context: milestone.context });
      }
    }
    const missed = mine.filter((s) => s.attendance === "no_asistio").sort((a, b) => b.date.localeCompare(a.date))[0];
    if (missed) {
      const info = missedReason(missed.date, t);
      const attendedAfter = mine.some((s) => s.attendance === "asistio" && s.date > missed.date);
      if (info && !attendedAfter) {
        out.push({ clientId: client.id, clientName: client.name, kind: "recordatorio", reason: info.reason, context: info.context });
      }
    }
  }
  return out;
}

const suggestionIdOf = (raw: RawSuggestion) => `${raw.clientId}:${raw.reason}`;
const isHidden = (templateId: string) => db().settings.hiddenTemplateIds.includes(templateId);

/** Plantillas entre las que rota la sugerencia: las elegibles visibles; si no queda ninguna, las visibles del tipo. */
function rotationFor(trainerId: string, raw: RawSuggestion): MessageTemplate[] {
  const eligible = eligibleTemplates(trainerId, raw.kind, raw.context).filter((t) => !isHidden(t.id));
  return eligible.length > 0 ? eligible : listMessageTemplates(trainerId, raw.kind).filter((t) => !isHidden(t.id));
}

/** La elegida (si sigue visible) o la primera de la rotación. */
function selectedTemplate(trainerId: string, raw: RawSuggestion): MessageTemplate {
  const pick = db().suggestionPicks[suggestionIdOf(raw)];
  const picked = listMessageTemplates(trainerId, raw.kind).find((t) => t.id === pick && !isHidden(t.id));
  return picked ?? rotationFor(trainerId, raw)[0];
}

/** La siguiente visible después de la elegida (en vuelta); la primera si la elegida no está en la rotación. */
function followingTemplate(trainerId: string, raw: RawSuggestion): MessageTemplate {
  const current = selectedTemplate(trainerId, raw).id;
  const order = [...eligibleTemplates(trainerId, raw.kind, raw.context), ...listMessageTemplates(trainerId, raw.kind)];
  const rotation = rotationFor(trainerId, raw);
  const at = order.findIndex((t) => t.id === current);
  const after = order.slice(at + 1).find((t) => t.id !== current && rotation.some((r) => r.id === t.id));
  return after ?? rotation[0];
}

function buildSuggestions(trainerId: string): MessageSuggestion[] {
  const s = db();
  return rawSuggestions(trainerId).map((raw) => {
    const id = suggestionIdOf(raw);
    const template = selectedTemplate(trainerId, raw);
    const sent = s.sentMessages.find((m) => m.trainerId === trainerId && m.suggestionId === id) ?? null;
    return {
      id,
      clientId: raw.clientId,
      clientName: raw.clientName,
      kind: raw.kind,
      reason: raw.reason,
      templateId: template.id,
      text: sent?.text ?? fillTemplate(template.text, firstName(raw.clientName)),
      sent: sent ? { ...sent } : null,
    };
  });
}

/** Sugerencias de hoy (felicitación al cumplir hitos, recordatorio tras una falta). Incluye las ya enviadas, marcadas con `sent`. */
export function listMessageSuggestions(trainerId: string): MessageSuggestion[] {
  return owns(trainerId) ? buildSuggestions(trainerId) : [];
}
function suggestionOf(trainerId: string, suggestionId: string): MessageSuggestion {
  requireTrainer(trainerId);
  return buildSuggestions(trainerId).find((x) => x.id === suggestionId) ?? fail("Esa sugerencia ya no está disponible.");
}
/** "Enviar mensaje" (simulado: el cliente lo ve en su Inicio). Error si ya se envió. */
export function sendSuggestion(trainerId: string, suggestionId: string): SentMessage {
  const suggestion = suggestionOf(trainerId, suggestionId);
  if (suggestion.sent) fail(`Ya le enviaste este mensaje a ${firstName(suggestion.clientName)}.`);
  const message: SentMessage = {
    id: newId("msg"),
    trainerId,
    clientId: suggestion.clientId,
    kind: suggestion.kind,
    text: suggestion.text,
    suggestionId: suggestion.id,
    sentAt: nowISO(),
    liked: false,
  };
  db().sentMessages.push(message);
  commit();
  return { ...message };
}
/** Sugerencia sin enviar junto con sus datos crudos. */
function openSuggestion(trainerId: string, suggestionId: string): RawSuggestion {
  if (suggestionOf(trainerId, suggestionId).sent) fail("Este mensaje ya se envió.");
  return rawSuggestions(trainerId).find((r) => suggestionIdOf(r) === suggestionId)!;
}

/** "Otro mensaje": cambia a la siguiente plantilla visible del mismo tipo. */
export function nextSuggestionText(trainerId: string, suggestionId: string): MessageSuggestion {
  const raw = openSuggestion(trainerId, suggestionId);
  db().suggestionPicks[suggestionId] = followingTemplate(trainerId, raw).id;
  commit();
  return suggestionOf(trainerId, suggestionId);
}
/** Banco de mensajes (de Flexivo + propios del coach). */
export function listMessageTemplates(trainerId: string, kind?: MessageKind): MessageTemplate[] {
  if (!owns(trainerId)) return [];
  const custom = db().customTemplates.filter((t) => t.trainerId === trainerId && (!kind || t.kind === kind));
  return [...bankTemplates(kind).map(toTemplate), ...custom.map((t) => ({ ...t }))];
}
/** Mensaje propio. Texto 5–200 caracteres. */
export function addMessageTemplate(trainerId: string, kind: MessageKind, text: string): MessageTemplate {
  requireTrainer(trainerId);
  if (kind !== "felicitacion" && kind !== "recordatorio") fail("Tipo de mensaje inválido.");
  const clean = (text ?? "").trim();
  if (clean.length < 5 || clean.length > 200) fail("El mensaje debe tener entre 5 y 200 caracteres.");
  const template: MessageTemplate = { id: newId("tpl"), trainerId, kind, text: clean };
  db().customTemplates.push(template);
  commit();
  return { ...template };
}

// ---------- Coach: notificaciones ----------

/** Más nuevas primero. */
export function listNotifications(trainerId: string): CoachNotification[] {
  if (!owns(trainerId)) return [];
  const s = db();
  const at = nowDate();
  const nowMs = at.getTime();
  const out: CoachNotification[] = [];
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));

  // Asistencia: sesiones terminadas hace al menos `askAttendanceAfterMin` sin marcar.
  for (const session of sessionsOf(trainerId)) {
    if (session.attendance !== "sin_marcar") continue;
    const askAt = new Date(sessionWindow(session).end.getTime() + s.settings.askAttendanceAfterMin * 60_000);
    if (askAt.getTime() <= nowMs) {
      out.push({ kind: "asistencia", id: `asistencia:${session.id}`, at: askAt.toISOString(), session: { ...session }, clientName: names.get(session.clientId) ?? "" });
    }
  }

  // Pagos recibidos en los últimos 7 días.
  for (const payment of paymentsOf(trainerId)) {
    if (payment.status !== "paid" || !payment.confirmedAt) continue;
    const confirmedMs = new Date(payment.confirmedAt).getTime();
    if (confirmedMs > nowMs || nowMs - confirmedMs > 7 * 86_400_000) continue;
    const pkg = s.packages.find((p) => p.paymentId === payment.id);
    const what = payment.kind === "sesion_extra" ? "sesión extra" : pkg ? `paquete de ${pkg.sessions} sesiones` : "paquete";
    out.push({
      kind: "pago_recibido",
      id: `pago:${payment.id}`,
      at: payment.confirmedAt,
      payment: { ...payment },
      clientName: names.get(payment.clientId) ?? "",
      detail: `${payment.method === "card" ? "Tarjeta" : "SINPE Móvil"} · ${what}`,
    });
  }

  // Faltas seguidas al horario fijo.
  for (const client of clientsOf(trainerId)) {
    const { misses, latest } = missStreak(client.id);
    if (misses < MISSES_TO_SUGGEST || !latest) continue;
    const when = recurringOf(client.id).map((r) => `${weekdayShort(r.weekday)} ${formatTime12(r.start)}`);
    out.push({
      kind: "horario_fijo",
      id: `fijo:${client.id}:${sessionKey(latest)}`,
      at: new Date(Math.min(sessionWindow(latest).end.getTime(), nowMs)).toISOString(),
      clientId: client.id,
      clientName: client.name,
      misses,
      detail: `${firstName(client.name)} faltó ${misses} veces seguidas a su horario fijo (${joinList(when)}). ¿Le quitás el horario fijo para que busque su espacio?`,
    });
  }

  // Deudas y paquetes por terminar.
  const t = todayCR();
  for (const client of clientsOf(trainerId)) {
    const summary = summaryOf(client);
    const { pkg, progress } = summary;
    if (summary.status === "vencido") {
      let atMs: number;
      let detail: string;
      if (pkg && pkg.expiresOn < t) {
        const days = diffDays(t, pkg.expiresOn);
        atMs = crInstant(addDays(pkg.expiresOn, 1), "08:00").getTime();
        detail = `Venció hace ${days} ${days === 1 ? "día" : "días"}. Ya recibió los avisos de cobro.`;
      } else if (pkg) {
        const last = s.sessions.filter((x) => x.packageId === pkg.id && x.attendance !== "sin_marcar").sort(bySessionTime).pop();
        atMs = last ? sessionWindow(last).end.getTime() : crInstant(pkg.startDate, "08:00").getTime();
        detail = "Terminó su paquete. Ya recibió los avisos de cobro.";
      } else {
        atMs = new Date(client.createdAt).getTime();
        detail = "No tiene paquete. Ya recibió los avisos de cobro.";
      }
      out.push({
        kind: "deuda",
        id: `deuda:${client.id}:${pkg?.id ?? "sin-paquete"}`,
        at: new Date(Math.min(atMs, nowMs)).toISOString(),
        clientId: client.id,
        clientName: client.name,
        amountCRC: summary.amountDueCRC,
        detail,
        whatsappText:
          s.settings.whatsappOnOverdue
            ? `Hola ${firstName(client.name)}, soy ${firstName(s.trainer.name)}. Tu paquete venció; podés renovarlo desde la app cuando querás.`
            : null,
      });
    } else if (pkg && progress && pkg.state === "pagado" && !pendingSinpeOf(client.id) && progress.remaining === 1) {
      const last = s.sessions.filter((x) => x.packageId === pkg.id && x.attendance !== "sin_marcar").sort(bySessionTime).pop();
      const atMs = last ? sessionWindow(last).end.getTime() : crInstant(pkg.startDate, "08:00").getTime();
      out.push({
        kind: "por_terminar",
        id: `terminar:${client.id}:${pkg.id}`,
        at: new Date(Math.min(atMs, nowMs)).toISOString(),
        clientId: client.id,
        clientName: client.name,
        detail: `Le queda 1 de ${progress.total} sesiones. Avisale para que renueve.`,
      });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

// ---------- Coach: rutinas, favoritas y biblioteca ----------

export function listClientRoutines(trainerId: string, clientId: string): Routine[] {
  if (!clientOf(trainerId, clientId)) return [];
  return db().routines.filter((r) => r.trainerId === trainerId && r.clientId === clientId).map(toRoutine);
}
export function getRoutineInput(trainerId: string, routineId: string): RoutineInput | null {
  const r = owns(trainerId) ? db().routines.find((x) => x.id === routineId && x.trainerId === trainerId) : undefined;
  return r ? { name: r.name, weekdays: [...r.weekdays], exercises: r.exercises.map(withTechnique) } : null;
}

const GROUPED_TECHNIQUES = ["superserie", "biserie", "triserie", "circuito"];

function validateRoutineInput(trainerId: string, input: RoutineInput): RoutineExerciseInput[] {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 60) fail("El nombre de la rutina debe tener entre 1 y 60 caracteres.");
  if (!Array.isArray(input.exercises) || input.exercises.length < 1) fail("Agregá al menos un ejercicio.");
  if (input.exercises.length > 20) fail("Una rutina puede tener hasta 20 ejercicios.");
  if (!Array.isArray(input.weekdays) || input.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6) || new Set(input.weekdays).size !== input.weekdays.length) {
    fail("Los días de la rutina no pueden repetirse.");
  }
  return input.exercises.map((e) => {
    if (!resolveExercise(trainerId, e.exerciseId)) fail("Hay un ejercicio que no existe en la biblioteca.");
    if (!Number.isInteger(e.sets) || e.sets < 1 || e.sets > 10) fail("Las series deben ser de 1 a 10.");
    const reps = typeof e.reps === "string" ? e.reps.trim() : "";
    if (reps.length < 1 || reps.length > 12) fail("Indicá las repeticiones (máximo 12 caracteres).");
    if (e.restSec !== null && (!Number.isInteger(e.restSec) || e.restSec < 0 || e.restSec > 600)) fail("El descanso debe ser de 0 a 600 segundos.");
    const note = typeof e.note === "string" ? e.note.trim() : "";
    const technique = e.technique ?? "serie";
    if (!Object.hasOwn(TECHNIQUES, technique)) fail("Elegí un tipo de ejecución de la lista.");
    const grouped = GROUPED_TECHNIQUES.includes(technique);
    const group = grouped ? (e.group ?? "") : null;
    if (group !== null && !/^[A-H]$/.test(group)) fail("Elegí la letra del grupo (de la A a la H).");
    return { exerciseId: e.exerciseId, technique, group, sets: e.sets, reps, restSec: e.restSec, note: note || null };
  });
}

/** Duración estimada: series × (45 s de trabajo + descanso), redondeada a 5 min. */
function estimateDuration(items: RoutineExerciseInput[]): number {
  const seconds = items.reduce((sum, e) => sum + e.sets * (45 + (e.restSec ?? 60)), 0);
  return Math.max(5, Math.round(seconds / 60 / 5) * 5);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Guarda (o actualiza, si ya hay una con el mismo nombre) la favorita de una rutina. */
function upsertFavorite(trainerId: string, input: RoutineInput, items: RoutineExerciseInput[]): FavoriteRoutine {
  const name = input.name.trim();
  const existing = db().favorites.find((f) => f.trainerId === trainerId && sameName(f.name, name));
  if (existing) {
    existing.name = name;
    existing.weekdays = [...input.weekdays];
    existing.exercises = items.map((e) => ({ ...e }));
    existing.durationMin = estimateDuration(items);
    return existing;
  }
  const fav: FavoriteRoutine = {
    id: newId("fav"),
    trainerId,
    name,
    weekdays: [...input.weekdays],
    exercises: items.map((e) => ({ ...e })),
    durationMin: estimateDuration(items),
  };
  db().favorites.push(fav);
  return fav;
}

/**
 * Valida (Error en español): nombre 1–60, 1–20 ejercicios existentes (biblioteca o del coach),
 * sets 1–10, reps 1–12 caracteres, restSec null o 0–600, días sin repetir.
 * options.favorite: también la guarda (o actualiza) como favorita con el mismo nombre.
 */
export function assignRoutine(
  trainerId: string,
  clientId: string,
  input: RoutineInput,
  options?: { favorite?: boolean; fromFavoriteId?: string | null },
): Routine {
  const client = requireClient(trainerId, clientId);
  const items = validateRoutineInput(trainerId, input);
  if (options?.favorite) upsertFavorite(trainerId, input, items);
  const routine: StoredRoutine = {
    id: newId("rut"),
    trainerId,
    clientId: client.id,
    name: input.name.trim(),
    weekdays: [...input.weekdays],
    exercises: items,
    fromFavoriteId: options?.fromFavoriteId ?? null,
  };
  // Al frente: las asignadas más nuevas salen primero.
  db().routines.unshift(routine);
  commit();
  return toRoutine(routine);
}
export function updateRoutine(
  trainerId: string,
  routineId: string,
  input: RoutineInput,
  options?: { favorite?: boolean },
): Routine {
  requireTrainer(trainerId);
  const routine = db().routines.find((r) => r.id === routineId && r.trainerId === trainerId) ?? fail("Rutina no encontrada.");
  const items = validateRoutineInput(trainerId, input);
  if (options?.favorite) upsertFavorite(trainerId, input, items);
  routine.name = input.name.trim();
  routine.weekdays = [...input.weekdays];
  routine.exercises = items;
  commit();
  return toRoutine(routine);
}
export function deleteRoutine(trainerId: string, routineId: string): void {
  requireTrainer(trainerId);
  const s = db();
  if (!s.routines.some((r) => r.id === routineId && r.trainerId === trainerId)) fail("Rutina no encontrada.");
  s.routines = s.routines.filter((r) => r.id !== routineId);
  for (const session of s.sessions) if (session.routineId === routineId) session.routineId = null;
  commit();
}
/** true si la rutina tiene una favorita con su mismo nombre (estrella encendida en el editor). */
export function isRoutineFavorite(trainerId: string, routineId: string): boolean {
  if (!owns(trainerId)) return false;
  const s = db();
  const routine = s.routines.find((r) => r.id === routineId && r.trainerId === trainerId);
  return !!routine && s.favorites.some((f) => f.trainerId === trainerId && sameName(f.name, routine.name));
}

const cloneFavorite = (f: FavoriteRoutine): FavoriteRoutine => ({ ...f, weekdays: [...f.weekdays], exercises: f.exercises.map(withTechnique) });

export function listFavorites(trainerId: string): FavoriteRoutine[] {
  return owns(trainerId) ? db().favorites.filter((f) => f.trainerId === trainerId).map(cloneFavorite) : [];
}
export function getFavorite(trainerId: string, favoriteId: string): FavoriteRoutine | null {
  const f = owns(trainerId) ? db().favorites.find((x) => x.id === favoriteId && x.trainerId === trainerId) : undefined;
  return f ? cloneFavorite(f) : null;
}
/** Crea una favorita (sin límite). */
export function createFavorite(trainerId: string, input: RoutineInput): FavoriteRoutine {
  requireTrainer(trainerId);
  const items = validateRoutineInput(trainerId, input);
  const fav: FavoriteRoutine = {
    id: newId("fav"),
    trainerId,
    name: input.name.trim(),
    weekdays: [...input.weekdays],
    exercises: items,
    durationMin: estimateDuration(items),
  };
  db().favorites.push(fav);
  commit();
  return cloneFavorite(fav);
}
export function updateFavorite(trainerId: string, favoriteId: string, input: RoutineInput): FavoriteRoutine {
  requireTrainer(trainerId);
  const fav = db().favorites.find((f) => f.id === favoriteId && f.trainerId === trainerId) ?? fail("Favorita no encontrada.");
  const items = validateRoutineInput(trainerId, input);
  fav.name = input.name.trim();
  fav.weekdays = [...input.weekdays];
  fav.exercises = items;
  fav.durationMin = estimateDuration(items);
  commit();
  return cloneFavorite(fav);
}
export function deleteFavorite(trainerId: string, favoriteId: string): void {
  requireTrainer(trainerId);
  const s = db();
  if (!s.favorites.some((f) => f.id === favoriteId && f.trainerId === trainerId)) fail("Favorita no encontrada.");
  s.favorites = s.favorites.filter((f) => f.id !== favoriteId);
  commit();
}
/** "Asignar a [cliente]": copia la favorita como rutina del cliente. */
export function assignFavorite(trainerId: string, favoriteId: string, clientId: string): Routine {
  requireClient(trainerId, clientId);
  const fav = db().favorites.find((f) => f.id === favoriteId && f.trainerId === trainerId) ?? fail("Favorita no encontrada.");
  return assignRoutine(trainerId, clientId, { name: fav.name, weekdays: fav.weekdays, exercises: fav.exercises }, { fromFavoriteId: fav.id });
}

export interface ExerciseFilter {
  query?: string;
  muscle?: MuscleGroup;
  equipment?: string;
}
/** 107 de la biblioteca + los creados por el coach; con el video que ve este coach. Orden por nombre. */
export function listExerciseLibrary(trainerId: string, filter?: ExerciseFilter): LibraryExercise[] {
  const q = normalizeText(filter?.query ?? "");
  return allExercises(trainerId).filter(
    (e) =>
      (!filter?.muscle || e.muscle === filter.muscle) &&
      (!filter?.equipment || e.equipment === filter.equipment) &&
      (!q || normalizeText(`${e.nameEs} ${e.nameEn}`).includes(q)),
  );
}
export function getLibraryExercise(trainerId: string, exerciseId: string): LibraryExercise | null {
  return resolveExercise(trainerId, exerciseId);
}
export function listEquipmentOptions(trainerId: string): string[] {
  return equipmentOptionsOf(trainerId);
}
/** Total de ejercicios disponibles para el coach (107 + propios). */
export function countLibrary(trainerId: string): number {
  return allExercises(trainerId).length;
}

function coachVideo(youtubeId: string): ExerciseVideo {
  return { youtubeId, title: null, channel: "Agregado por el coach", source: "coach" };
}

/** "Crear ejercicio nuevo". Nombre 2–60, al menos 1 paso, link de YouTube opcional (validado). */
export function createExercise(trainerId: string, input: NewExerciseInput): LibraryExercise {
  requireTrainer(trainerId);
  const nameEs = (input.nameEs ?? "").trim();
  if (nameEs.length < 2 || nameEs.length > 60) fail("El nombre del ejercicio debe tener entre 2 y 60 caracteres.");
  if (!(MUSCLE_GROUPS as readonly string[]).includes(input.muscle)) fail("Elegí el músculo principal.");
  const equipment = (input.equipment ?? "").trim();
  if (!equipment || equipment.length > 40) fail("Indicá el equipo (por ejemplo, Mancuernas o Peso corporal).");
  const instructions = (input.instructions ?? []).map((i) => i.trim()).filter(Boolean);
  if (instructions.length < 1) fail("Agregá al menos un paso de cómo hacerlo.");
  const url = (input.youtubeUrl ?? "").trim();
  const youtubeId = url ? (parseYouTubeId(url) ?? fail("Ese link no es de YouTube")) : null;
  const exercise: LibraryExercise = {
    id: `custom_${newId("ex").slice(3)}`,
    nameEs,
    nameEn: nameEs,
    category: "fuerza",
    equipment,
    level: "principiante",
    muscle: input.muscle,
    secondaryMuscles: [],
    instructions,
    video: null,
    source: "coach",
  };
  const s = db();
  s.customExercises.push(exercise);
  if (youtubeId) s.exerciseVideos[exercise.id] = coachVideo(youtubeId);
  commit();
  return resolveExercise(trainerId, exercise.id)!;
}
/** Link de YouTube por ejercicio (v5). Error "Ese link no es de YouTube". null o "" vuelve al precargado. */
export function setExerciseVideo(trainerId: string, exerciseId: string, url: string | null): ExerciseVideo | null {
  requireTrainer(trainerId);
  if (!resolveExercise(trainerId, exerciseId)) fail("Ejercicio no encontrado.");
  const raw = (url ?? "").trim();
  if (!raw) {
    delete db().exerciseVideos[exerciseId];
    commit();
    return resolveExercise(trainerId, exerciseId)?.video ?? null;
  }
  const youtubeId = parseYouTubeId(raw) ?? fail("Ese link no es de YouTube");
  const video = coachVideo(youtubeId);
  db().exerciseVideos[exerciseId] = video;
  commit();
  return { ...video };
}

// ---------- Cliente (por accessToken) ----------

export interface ClientHome {
  client: Client;
  coachName: string;
  summary: ClientSummary;
  /** Último mensaje del coach (felicitación o recordatorio), o null. */
  latestMessage: SentMessage | null;
  /** "Tus sesiones": la última pasada y las próximas dos. */
  sessions: AgendaEntry[];
  /** "Lun y Jue · 6:00 a. m." (según sus sesiones agendadas), o null. */
  scheduleLabel: string | null;
  // ---- v7 ----
  /** Ánimo de la mascota y mensaje de motivación. */
  mood: Mood;
  /** Próxima fecha de pago: vencimiento del paquete actual (o hoy si está vencido); null sin paquete. */
  nextPaymentDate: ISODate | null;
  /** Personalización del coach que ve este cliente. */
  branding: Branding;
  /** v8: siempre true (ya no hay Free). Se mantiene por compatibilidad. */
  pro: boolean;
  /** v8: cuántas sesiones puede reagendar este mes. */
  reschedule: RescheduleAllowance;
}
/** null si el token no es válido. */
export function getClientHome(accessToken: string): ClientHome | null {
  const client = clientByToken(accessToken);
  if (!client) return null;
  const s = db();
  const at = nowDate();
  const mine = s.sessions.filter((x) => x.clientId === client.id).sort(bySessionTime);
  const finished = mine.filter((x) => sessionWindow(x).end.getTime() <= at.getTime());
  const upcoming = mine.filter((x) => sessionWindow(x).end.getTime() > at.getTime());
  const shown = [...finished.slice(-1), ...upcoming.slice(0, 2)];
  const agendaBase = [...mine];
  const entries = agendaEntries(shown, agendaBase);

  const planned = mine.filter((x) => x.date >= todayCR() && x.attendance !== "no_asistio");
  let scheduleLabel: string | null = null;
  if (planned.length > 0) {
    const days = [...new Set(planned.map((x) => weekdayOf(x.date)))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    scheduleLabel = `${joinList(days.map(weekdayShort))} · ${formatTime12(planned[0].start)}`;
  }
  const latest = s.sentMessages.filter((m) => m.clientId === client.id).sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
  const summary = summaryOf(client);
  const { pkg, progress } = summary;
  return {
    client: { ...client },
    coachName: s.trainer.name,
    summary,
    latestMessage: latest ? { ...latest } : null,
    sessions: entries,
    scheduleLabel,
    mood: moodFor(pkg ? mine.filter((x) => x.packageId === pkg.id) : [], progress?.total ?? 0, todayCR()),
    nextPaymentDate: nextPaymentDateFor(pkg, summary.status, todayCR()),
    branding: cloneBranding(),
    pro: true,
    reschedule: allowanceFor(client),
  };
}
/** Corazón en el mensaje del coach (alterna). */
export function toggleMessageLike(accessToken: string, messageId: string): void {
  const client = requireClientByToken(accessToken);
  const message = db().sentMessages.find((m) => m.id === messageId && m.clientId === client.id) ?? fail("No encontramos ese mensaje.");
  message.liked = !message.liked;
  commit();
}

/** Horario fijo que se cruza con ese día de la semana y hora, filtrado por quién lo tiene. */
function recurringAt(trainerId: string, weekday: Weekday, start: HHMM, matches: (r: RecurringSlot) => boolean): RecurringSlot | undefined {
  const durationMin = db().settings.sessionMinutes;
  return db().recurringSlots.find(
    (r) => r.trainerId === trainerId && r.weekday === weekday && matches(r) && overlaps({ start: r.start, durationMin }, { start, durationMin }),
  );
}

/** Para el cliente: falla si ese espacio es el horario fijo de otro. */
function assertNotReservedForOthers(client: Client, date: ISODate, start: HHMM): void {
  if (recurringAt(client.trainerId, weekdayOf(date), start, (r) => r.clientId !== client.id)) {
    fail("Ese horario está reservado para otro cliente.");
  }
}

/** Espacios libres que se le ofrecen a `clientId`: sin los fijos de otros y con los suyos marcados. */
function freeSlotsFor(trainerId: string, from: ISODate, days: number, clientId: string): FreeSlot[] {
  const settings = db().settings;
  const nowMs = nowDate().getTime();
  const taken = sessionsOf(trainerId);
  const times = [...settings.freeSlotTimes].sort();
  const out: FreeSlot[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    if (!settings.workDays.includes(weekdayOf(date)) || blockedDayOn(trainerId, date)) continue;
    for (const start of times) {
      const slot = { start, durationMin: settings.sessionMinutes };
      if (crInstant(date, start).getTime() <= nowMs) continue;
      if (taken.some((x) => x.date === date && overlaps(x, slot))) continue;
      const weekday = weekdayOf(date);
      if (recurringAt(trainerId, weekday, start, (r) => r.clientId !== clientId)) continue;
      const mine = db().recurringSlots.some((r) => r.clientId === clientId && r.weekday === weekday && r.start === start);
      out.push({ date, start, durationMin: settings.sessionMinutes, ...(mine ? { reservedForYou: true } : {}) });
    }
  }
  return out;
}

/** Para el cliente: falla si su coach bloqueó esa fecha. */
function assertNotBlockedForClient(trainerId: string, date: ISODate): void {
  const blocked = blockedDayOn(trainerId, date);
  if (!blocked) return;
  const reason = blocked.reason ? ` (${blocked.reason})` : "";
  fail(`${firstName(db().trainer.name)} bloqueó el ${formatDayMonth(date)}${reason}.`);
}

/** Espacios libres del coach desde `from` por `days` días (sin ocupados, pasados ni días bloqueados). */
export function listFreeSlots(accessToken: string, from: ISODate, days: number): FreeSlot[] {
  const client = requireClientByToken(accessToken);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) fail("La fecha no es válida.");
  if (!Number.isInteger(days) || days < 1 || days > 90) fail("Los días a mostrar deben ser de 1 a 90.");
  return freeSlotsFor(client.trainerId, from, days, client.id);
}
/** Agenda una sesión. Error si no le quedan sesiones por agendar, si el espacio no está libre o ya pasó, o si el paquete no está pagado. */
export function bookSession(accessToken: string, date: ISODate, start: HHMM): AgendaEntry {
  const client = requireClientByToken(accessToken);
  const pkg = currentPackage(client.id);
  if (!pkg || pkg.state !== "pagado") fail("Tu paquete todavía no está pagado. Cuando tu coach confirme el pago podés agendar.");
  if (date > pkg.expiresOn) fail("Esa fecha es después del vencimiento de tu paquete.");
  const progress = progressOf(pkg);
  if (progress.remaining <= 0) fail("Ya usaste todas las sesiones de tu paquete. Renovalo para agendar más.");
  if (progress.toBook <= 0) fail("Ya agendaste todas las sesiones de tu paquete.");
  if (crInstant(date, start).getTime() <= nowDate().getTime()) fail("Ese horario ya pasó. Elegí otro.");
  assertNotBlockedForClient(client.trainerId, date);
  assertNotReservedForOthers(client, date, start);
  const free = freeSlotsFor(client.trainerId, date, 1, client.id).find((slot) => slot.start === start);
  if (!free) fail("Ese espacio ya no está disponible. Elegí otro.");
  const session = addStoredSession(client, pkg, date, start, free.durationMin);
  commit();
  const mine = db().sessions.filter((x) => x.clientId === client.id);
  return agendaEntries([session], mine)[0];
}

export interface ClientPackageView {
  client: Client;
  coachName: string;
  coachSinpe: string;
  pkg: ClientPackage | null;
  progress: PackageProgress | null;
  status: ClientStatus;
  offers: PackageOffer[];
  extraSessionPriceCRC: Colones;
  /** SINPE reportado y sin confirmar, o null: mientras exista no se ofrece pagar otra vez. */
  pendingPayment: Payment | null;
  payments: Payment[];
}
export function getClientPackage(accessToken: string): ClientPackageView | null {
  const client = clientByToken(accessToken);
  if (!client) return null;
  const s = db();
  const summary = summaryOf(client);
  const pending = pendingSinpeOf(client.id);
  return {
    client: { ...client },
    coachName: s.trainer.name,
    coachSinpe: s.trainer.sinpePhone,
    pkg: summary.pkg ? { ...summary.pkg } : null,
    progress: summary.progress,
    status: summary.status,
    offers: listPackageOffers(client.trainerId),
    extraSessionPriceCRC: s.extraSessionPriceCRC,
    pendingPayment: pending ? { ...pending } : null,
    payments: listPayments(client.trainerId, client.id),
  };
}
export function setClientGoal(accessToken: string, goal: Goal): void {
  const client = requireClientByToken(accessToken);
  if (!(["Bajar grasa", "Ganar músculo", "Tonificar"] as Goal[]).includes(goal)) fail("Meta inválida.");
  client.goal = goal;
  commit();
}

/** Cobros con tarjeta en curso por cliente (evita el doble toque mientras se espera a la pasarela). */
const inFlight = new Set<string>();

/** Cobra con la tarjeta guardada: cargo en la pasarela simulada y confirmación por webhook firmado (verificado e idempotente). */
async function chargeCard(client: Client, kind: PaymentKind, offerId: string | null, amountCRC: Colones, description: string): Promise<Payment> {
  const s = db();
  if (!client.cardLast4) fail("Todavía no tenés una tarjeta guardada. Pagá por SINPE.");
  if (pendingSinpeOf(client.id)) fail("Ya tenés un SINPE por confirmar. Esperá a que tu coach lo revise.");
  if (inFlight.has(client.id)) fail("Ya estamos procesando tu pago. Esperá un momento.");
  inFlight.add(client.id);
  let payment: Payment | null = null;
  try {
    const provider = getPaymentProvider();
    const paymentId = newId("pay");
    const input: ChargeInput = { trainer: s.trainer, client, amountCRC, kind, description, paymentId };
    const charge = await provider.createCharge(input);
    payment = {
      id: paymentId,
      trainerId: client.trainerId,
      clientId: client.id,
      kind,
      amountCRC,
      method: "card",
      status: "pending_confirmation",
      reference: charge.chargeId,
      receiptDataUrl: null,
      fees: null,
      createdAt: nowISO(),
      confirmedAt: null,
    };
    s.payments.push(payment);
    s.cardIntents[paymentId] = { kind, offerId };
    const { rawBody, headers } = await signEvent(buildChargeEvent(input, charge));
    processWebhookEvent(await provider.verifyWebhook(rawBody, headers));
    if (payment.status !== "paid") fail("La tarjeta rechazó el cobro. Probá con SINPE.");
    return { ...payment };
  } catch (error) {
    if (payment && payment.status === "pending_confirmation") {
      payment.status = "failed";
      delete s.cardIntents[payment.id];
      commit();
    }
    throw error;
  } finally {
    inFlight.delete(client.id);
  }
}

/**
 * Valida un SINPE reportado y agrega (sin guardar en disco) el pago por confirmar. Exige
 * referencia o comprobante; lo que venga tiene que ser válido.
 */
function addSinpePayment(client: Client, kind: PaymentKind, amountCRC: Colones, reference: string | null, receipt: string | null): Payment {
  const s = db();
  const receiptDataUrl = validateReceipt(receipt);
  const typed = (reference ?? "").trim();
  if (!typed && !receiptDataUrl) fail("Subí el comprobante de tu SINPE o escribí la referencia.");
  const ref = typed ? (normalizeSinpeReference(typed) ?? fail("La referencia debe tener entre 6 y 30 letras o números.")) : "";
  if (pendingSinpeOf(client.id)) fail("Ya tenés un SINPE por confirmar. Esperá a que tu coach lo revise.");
  if (inFlight.has(client.id)) fail("Ya estamos procesando tu pago. Esperá un momento.");
  const used =
    ref !== "" &&
    s.payments.some((p) => p.trainerId === client.trainerId && p.method === "sinpe" && p.status !== "failed" && p.reference.toLowerCase() === ref.toLowerCase());
  if (used) fail("Esa referencia ya fue usada. Revisá el comprobante de tu SINPE.");
  const payment: Payment = {
    id: newId("pay"),
    trainerId: client.trainerId,
    clientId: client.id,
    kind,
    amountCRC,
    method: "sinpe",
    status: "pending_confirmation",
    reference: ref,
    receiptDataUrl,
    fees: null,
    createdAt: nowISO(),
    confirmedAt: null,
  };
  s.payments.push(payment);
  return payment;
}

/** El cliente reporta su SINPE de un paquete: pago por confirmar y paquete nuevo en pendiente_sinpe. */
function reportSinpe(client: Client, offer: PackageOffer, reference: string | null, receipt: string | null): Payment {
  const s = db();
  const payment = addSinpePayment(client, "paquete", offer.priceCRC, reference, receipt);
  const today = todayCR();
  s.packages.push({
    id: newId("pkg"),
    trainerId: client.trainerId,
    clientId: client.id,
    sessions: offer.sessions,
    perWeek: offer.perWeek,
    priceCRC: offer.priceCRC,
    extraSessions: 0,
    startDate: today,
    expiresOn: expiryFor(today, offer.weeks),
    paymentId: payment.id,
    state: "pendiente_sinpe",
  });
  commit();
  return { ...payment };
}

/**
 * Comprar o renovar. method "card": cobro único a la tarjeta guardada (pasarela simulada,
 * webhook firmado): queda pagado al instante. method "sinpe": requiere comprobante
 * (PNG/JPG/WebP ≤ 300 KB) o sinpeReference (6–30 letras o números, no repetida); queda "SINPE por confirmar" hasta que el coach confirme.
 * Error si ya hay un pago por confirmar o si no tiene tarjeta guardada.
 * El paquete nuevo empieza hoy; si el actual tiene sesiones sin usar, se suman al nuevo.
 */
export async function buyPackage(
  accessToken: string,
  offerId: string,
  method: PaymentMethod,
  sinpeReference?: string,
  /** v9: comprobante (data URL de imagen). Con SINPE se exige comprobante O referencia. */
  receiptDataUrl?: string | null,
): Promise<Payment> {
  const client = requireClientByToken(accessToken);
  const offer = db().offers.find((o) => o.id === offerId && o.trainerId === client.trainerId) ?? fail("El paquete elegido no existe.");
  if (method === "card") {
    return chargeCard(client, "paquete", offer.id, offer.priceCRC, `Paquete de ${offer.sessions} sesiones - ${db().trainer.name}`);
  }
  if (method === "sinpe") return reportSinpe(client, offer, sinpeReference ?? null, receiptDataUrl ?? null);
  return fail("Método de pago inválido.");
}
/** "Sesión extra": suma 1 al paquete actual con cobro aparte a la tarjeta. Error si no hay paquete pagado. */
export async function buyExtraSession(accessToken: string): Promise<Payment> {
  const client = requireClientByToken(accessToken);
  const pkg = currentPackage(client.id);
  if (!pkg || pkg.state !== "pagado") fail("Necesitás un paquete pagado para sumar una sesión extra.");
  return chargeCard(client, "sesion_extra", null, db().extraSessionPriceCRC, `Sesión extra - ${db().trainer.name}`);
}

/** Rutinas del cliente (con pasos y video resueltos). La "de hoy" primero si hay. */
export function listMyRoutines(accessToken: string): Routine[] {
  const client = requireClientByToken(accessToken);
  const weekday = weekdayOf(todayCR());
  const mine = db().routines.filter((r) => r.trainerId === client.trainerId && r.clientId === client.id).map(toRoutine);
  return [...mine.filter((r) => r.weekdays.includes(weekday)), ...mine.filter((r) => !r.weekdays.includes(weekday))];
}
const MEASURES: { key: MeasureKey; label: string; unit: string; min: number; max: number }[] = [
  { key: "peso", label: "Peso", unit: "kg", min: 20, max: 300 },
  { key: "grasa", label: "% de grasa", unit: "%", min: 3, max: 70 },
  { key: "musculo", label: "Masa muscular", unit: "kg", min: 10, max: 120 },
];

/** Un punto por mes: la última medición de cada mes. */
function measureSeriesOf(clientId: string): MeasureSeries[] {
  const rows = db().measurements.filter((m) => m.clientId === clientId).sort((a, b) => a.date.localeCompare(b.date));
  return MEASURES.map(({ key, label, unit }) => {
    const byMonth = new Map<string, number>();
    for (const row of rows) byMonth.set(monthOf(row.date), row.values[key]);
    return { key, label, unit, points: [...byMonth.entries()].map(([month, value]) => ({ month, value })) };
  });
}

/** v7: Peso (kg), % de grasa (%) y Masa muscular (kg), un punto por mes. */
export function listMeasureSeries(accessToken: string): MeasureSeries[] {
  return measureSeriesOf(requireClientByToken(accessToken).id);
}

export interface ClientSettingsPatch {
  paymentReminders?: boolean;
  preferredMethod?: PaymentMethod;
  /** v9: obsoleto. El cliente ya no edita números SINPE en la app; si viene, se ignora. */
  sinpePhone?: string;
}
export function updateClientSettings(accessToken: string, patch: ClientSettingsPatch): Client {
  const client = requireClientByToken(accessToken);
  if (patch.paymentReminders !== undefined && typeof patch.paymentReminders !== "boolean") fail("Ajuste inválido.");
  if (patch.preferredMethod !== undefined) {
    if (patch.preferredMethod !== "card" && patch.preferredMethod !== "sinpe") fail("Método de pago inválido.");
    if (patch.preferredMethod === "card" && !client.cardLast4) fail("Todavía no tenés una tarjeta guardada.");
  }
  if (patch.paymentReminders !== undefined) client.paymentReminders = patch.paymentReminders;
  if (patch.preferredMethod !== undefined) client.preferredMethod = patch.preferredMethod;
  commit();
  return { ...client };
}

// =====================================================================================
// v7 (cambios pedidos por Brian). Contrato fijado por el agente de decisiones.
// =====================================================================================

// ---------- Free / PRO ----------

/** v8: ya no hay Free. Siempre true. */
export function isPro(trainerId: string): boolean {
  void trainerId;
  return true;
}
/** v8: sin efecto (se mantiene por compatibilidad). */
export function setPro(trainerId: string, pro: boolean): void {
  requireTrainer(trainerId);
  if (typeof pro !== "boolean") fail("Ajuste inválido.");
}
/** Funciones de Flexivo (se mantiene por compatibilidad). */
export function listProFeatures(): { key: ProFeature; title: string; detail: string }[] {
  return [
    { key: "clientes_ilimitados", title: "Clientes ilimitados", detail: "Agregá todos los clientes que tengás." },
    { key: "personalizacion", title: "La app con tu marca", detail: "Poné tu nombre, tu color y tu bienvenida en la app de tus clientes." },
    { key: "rutinas_ilimitadas", title: "Rutinas y planes ilimitados", detail: "Guardá todos los planes que querás." },
    { key: "ejercicios_propios", title: "Tus propios ejercicios", detail: "Creá los ejercicios que no estén en la biblioteca." },
    { key: "mensajes_propios", title: "Mensajes propios", detail: "Escribí felicitaciones y recordatorios a tu manera." },
    { key: "whatsapp_automatico", title: "Aviso automático por WhatsApp", detail: "Avisale a quien no ha pagado sin escribirle vos." },
    { key: "historial_pesos", title: "Historial de pesos", detail: "Tus clientes registran cuánto levantan y ven su avance." },
  ];
}

// ---------- Personalización ----------

const cloneBranding = (): Branding => ({ ...db().settings.branding });

export function getBranding(trainerId: string): Branding {
  requireTrainer(trainerId);
  return cloneBranding();
}
/** Valida largos, color y logo (ver Branding). */
export function updateBranding(trainerId: string, patch: Partial<Branding>): Branding {
  requireTrainer(trainerId);
  const settings = db().settings;
  settings.branding = mergeBranding(settings.branding, patch);
  commit();
  return cloneBranding();
}
/** Lo que ve el cliente: la personalización de su coach. */
export function getBrandingForClient(accessToken: string): Branding | null {
  return clientByToken(accessToken) ? cloneBranding() : null;
}

// ---------- Paquetes: crear y borrar ----------

const MAX_PACKAGE_OFFERS = 8;

/** "Agregar paquete". Mismas validaciones que updatePackageOffer. Máximo 8 ofertas. */
export function createPackageOffer(trainerId: string, input: NewPackageOfferInput): PackageOffer {
  requireTrainer(trainerId);
  if (listPackageOffers(trainerId).length >= MAX_PACKAGE_OFFERS) fail(`Podés tener hasta ${MAX_PACKAGE_OFFERS} paquetes. Quitá uno para agregar otro.`);
  const { sessions, perWeek, weeks, priceCRC } = input;
  if (sessions === undefined || perWeek === undefined || weeks === undefined || priceCRC === undefined) fail("Completá los datos del paquete.");
  validateOfferPatch({ sessions, perWeek, weeks, priceCRC });
  const offer: PackageOffer = { id: newId("offer"), trainerId, sessions, perWeek, weeks, priceCRC };
  db().offers.push(offer);
  commit();
  return { ...offer };
}
/** Quita una oferta (no afecta paquetes ya comprados). Error si es la última. */
export function deletePackageOffer(trainerId: string, offerId: string): void {
  requireTrainer(trainerId);
  const s = db();
  if (!s.offers.some((o) => o.id === offerId && o.trainerId === trainerId)) fail("Paquete no encontrado.");
  if (listPackageOffers(trainerId).length <= 1) fail("Necesitás al menos un paquete a la venta.");
  s.offers = s.offers.filter((o) => o.id !== offerId);
  commit();
}
/** Precio de la sesión extra: 1.000–200.000. */
export function setExtraSessionPrice(trainerId: string, priceCRC: Colones): Colones {
  requireTrainer(trainerId);
  if (!Number.isInteger(priceCRC) || priceCRC < 1_000 || priceCRC > 200_000) fail("La sesión extra debe costar entre ₡1.000 y ₡200.000.");
  db().extraSessionPriceCRC = priceCRC;
  commit();
  return priceCRC;
}

// ---------- Agenda completa y edición por el coach ----------

/** Agenda del coach de `from` por `days` días (1–31), ordenada por fecha y hora. Incluye marcadas y sin marcar. */
export function listAgenda(trainerId: string, from: ISODate, days: number): AgendaEntry[] {
  if (!isValidDate(from)) fail("La fecha no es válida.");
  if (!Number.isInteger(days) || days < 1 || days > 31) fail("Los días a mostrar deben ser de 1 a 31.");
  const until = addDays(from, days - 1);
  const all = sessionsOf(trainerId);
  return agendaEntries(all.filter((s) => s.date >= from && s.date <= until).sort(bySessionTime), all);
}

/** Reglas de fecha y hora para que el coach ponga una sesión. `ignoreId`: la sesión que se está moviendo. */
function assertCoachSlot(trainerId: string, date: ISODate, start: HHMM, durationMin: number, ignoreId: string | null): void {
  if (!isValidDate(date)) fail("La fecha no es válida.");
  if (!isValidTime(start)) fail("La hora debe tener el formato HH:MM, por ejemplo 07:15.");
  const minutes = timeToMinutes(start);
  if (minutes < AGENDA_FIRST_START || minutes > AGENDA_LAST_START) fail("Elegí una hora entre las 5:00 a. m. y las 9:00 p. m.");
  if (minutes % AGENDA_STEP_MIN !== 0) fail("Elegí una hora en pasos de 15 minutos, por ejemplo 7:00 o 7:15.");
  if (crInstant(date, start).getTime() <= nowDate().getTime()) fail("Ese horario ya pasó. Elegí otro.");
  if (blockedDayOn(trainerId, date)) fail("Ese día está bloqueado.");
  const clash = sessionsOf(trainerId).find((x) => x.id !== ignoreId && x.date === date && overlaps(x, { start, durationMin }));
  if (clash) {
    const name = firstName(clientOf(trainerId, clash.clientId)?.name ?? "otro cliente");
    fail(`Ese horario se cruza con la sesión de ${name} a las ${formatTime12(clash.start)}. Elegí otro.`);
  }
}

/**
 * Antes de cancelar o mover una sesión: su fecha no se vuelve a agendar sola. La sesión deja
 * de ser automática (quitar el horario fijo ya no la borra).
 */
function releaseFromRecurring(session: StoredSession): void {
  const s = db();
  const weekday = weekdayOf(session.date);
  const slotIds = s.recurringSlots
    .filter((r) => r.clientId === session.clientId && r.weekday === weekday && r.start === session.start)
    .map((r) => r.id);
  if (session.fromRecurring) slotIds.push(session.fromRecurring);
  for (const slotId of new Set(slotIds)) s.recurringSkips.push({ slotId, date: session.date });
  delete session.fromRecurring;
}

function unmarkedSession(trainerId: string, sessionId: string): Session {
  requireTrainer(trainerId);
  const session = sessionOf(trainerId, sessionId) ?? fail("Sesión no encontrada.");
  if (session.attendance !== "sin_marcar") fail("Esa sesión ya tiene la asistencia marcada. Quitá la marca para cambiarla.");
  return session;
}

const coachEntry = (trainerId: string, session: Session): AgendaEntry => agendaEntries([session], sessionsOf(trainerId))[0];

/**
 * Mover una sesión (solo sin marcar). Hora entre 05:00 y 21:00 en pasos de 15 min, que no se
 * cruce con otra sesión del coach. No puede quedar en el pasado. Error en español si no.
 */
export function rescheduleSession(trainerId: string, sessionId: string, date: ISODate, start: HHMM): AgendaEntry {
  const session = unmarkedSession(trainerId, sessionId);
  assertCoachSlot(trainerId, date, start, session.durationMin, session.id);
  const pkg = db().packages.find((p) => p.id === session.packageId);
  // No se puede correr más allá del vencimiento (una que ya estaba después puede adelantarse).
  if (pkg && date > pkg.expiresOn && date > session.date) fail("Esa fecha es después del vencimiento de su paquete.");
  if (date !== session.date || start !== session.start) releaseFromRecurring(session);
  session.date = date;
  session.start = start;
  commit();
  return coachEntry(trainerId, session);
}
/** Cancelar una sesión sin marcar (no descuenta: el cliente vuelve a tenerla por agendar). */
export function cancelSession(trainerId: string, sessionId: string): void {
  const session = unmarkedSession(trainerId, sessionId);
  releaseFromRecurring(session);
  const s = db();
  s.sessions = s.sessions.filter((x) => x.id !== session.id);
  commit();
}
/** El coach agenda una sesión para un cliente (mismas reglas de hora que rescheduleSession; requiere que le queden sesiones por agendar). */
export function addSessionForClient(trainerId: string, clientId: string, date: ISODate, start: HHMM): AgendaEntry {
  const client = requireClient(trainerId, clientId);
  const pkg = currentPackage(client.id);
  if (!pkg || pkg.state !== "pagado") fail("Este cliente todavía no tiene un paquete pagado.");
  const progress = progressOf(pkg);
  if (progress.remaining <= 0) fail("Ya usó todas las sesiones de su paquete. Tiene que renovarlo.");
  if (progress.toBook <= 0) fail("Ya tiene agendadas todas las sesiones de su paquete.");
  const { sessionMinutes } = db().settings;
  assertCoachSlot(trainerId, date, start, sessionMinutes, null);
  if (date > pkg.expiresOn) fail("Esa fecha es después del vencimiento de su paquete.");
  const session = addStoredSession(client, pkg, date, start, sessionMinutes);
  commit();
  return coachEntry(trainerId, session);
}

// ---------- Pesos por ejercicio y descanso ----------

/** Registrar el peso de hoy en un ejercicio (series opcionales, 1–20). Un registro por día. */
export function logExerciseWeight(accessToken: string, exerciseId: string, kg: number, reps: number | null, sets: number | null = null): WeightLog {
  const client = requireClientByToken(accessToken);
  const s = db();
  const inRoutine = s.routines.some((r) => r.clientId === client.id && r.exercises.some((e) => e.exerciseId === exerciseId));
  if (!inRoutine) fail("Ese ejercicio no está en tus rutinas.");
  if (!Number.isFinite(kg) || kg < 0.5 || kg > 500) fail("El peso debe estar entre 0,5 y 500 kg.");
  if (reps !== null && (!Number.isInteger(reps) || reps < 1 || reps > 100)) fail("Las repeticiones deben ser de 1 a 100.");
  if (sets !== null && (!Number.isInteger(sets) || sets < 1 || sets > 20)) fail("Las series deben ser de 1 a 20.");
  const date = todayCR();
  const rounded = Math.round(kg * 10) / 10;
  let log = s.weightLogs.find((l) => l.clientId === client.id && l.exerciseId === exerciseId && l.date === date);
  if (log) {
    log.kg = rounded;
    log.reps = reps;
    log.sets = sets;
  } else {
    log = { id: newId("kg"), clientId: client.id, exerciseId, date, kg: rounded, reps, sets };
    s.weightLogs.push(log);
  }
  commit();
  return { ...log };
}
/** Historial de pesos de un ejercicio, del más nuevo al más viejo . */
export function listExerciseWeights(accessToken: string, exerciseId: string): WeightLog[] {
  const client = requireClientByToken(accessToken);
  return db()
    .weightLogs.filter((l) => l.clientId === client.id && l.exerciseId === exerciseId)
    .map((l) => ({ ...l }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
/** Borrar un registro propio. */
export function deleteExerciseWeight(accessToken: string, logId: string): void {
  const client = requireClientByToken(accessToken);
  const s = db();
  if (!s.weightLogs.some((l) => l.id === logId && l.clientId === client.id)) fail("No encontramos ese registro.");
  s.weightLogs = s.weightLogs.filter((l) => l.id !== logId);
  commit();
}

// =====================================================================================
// v8 (reunión de Diego con Bryan). Contrato fijado por el agente de decisiones.
// Ya no hay Free: isPro() siempre es true y ningún límite de Free aplica. setPro y
// listProFeatures quedan solo por compatibilidad interna; la UI no los usa.
// =====================================================================================

// ---------- Membresía de Flexivo (simulada) ----------

/**
 * Cobra (simulado) cada período ya empezado si hay tarjeta y no pidió no renovar; si no, la deja
 * vencida. Idempotente: se llama antes de leer o cambiar la membresía.
 */
function settledMembership(trainerId: string): StoredMembership {
  requireTrainer(trainerId);
  const m = db().membership;
  const t = todayCR();
  let changed = false;
  while (!m.lapsed && t >= addMonths(m.anchor, m.periods)) {
    if (m.cardLast4 && !m.cancelAtPeriodEnd) {
      m.history.unshift({ date: addMonths(m.anchor, m.periods), amountUSD: MEMBERSHIP_PRICE_USD, status: "pagado" });
      m.periods += 1;
    } else {
      m.lapsed = true;
    }
    changed = true;
  }
  if (changed) persist();
  return m;
}

function membershipView(m: StoredMembership): Membership {
  const t = todayCR();
  const end = addMonths(m.anchor, m.periods);
  const status: Membership["status"] = t >= end ? "vencida" : m.periods > 0 ? "activa" : "prueba";
  const willCharge = status !== "vencida" && !m.cancelAtPeriodEnd && (status === "activa" || m.cardLast4 !== null);
  return {
    status,
    trialStartedOn: m.trialStartedOn,
    trialEndsOn: m.trialEndsOn,
    trialDaysLeft: status === "prueba" ? diffDays(m.trialEndsOn, t) : 0,
    priceUSD: MEMBERSHIP_PRICE_USD,
    cardLast4: m.cardLast4,
    nextChargeOn: willCharge ? end : null,
    cancelAtPeriodEnd: m.cancelAtPeriodEnd,
    history: m.history.map((h) => ({ ...h })),
  };
}

/** Estado de la membresía del coach: 3 meses de prueba desde la primera carga de la demo. */
export function getMembership(trainerId: string): Membership {
  return membershipView(settledMembership(trainerId));
}
/** "Administrar membresía" → guardar tarjeta (solo se guardan los últimos 4; 4 dígitos exactos). Al terminar la prueba se cobra solo. */
export function setMembershipCard(trainerId: string, last4: string): Membership {
  const m = settledMembership(trainerId);
  if (typeof last4 !== "string" || !/^\d{4}$/.test(last4)) fail("Ingresá solo los últimos 4 dígitos de tu tarjeta.");
  m.cardLast4 = last4;
  commit();
  return membershipView(m);
}
/** Pagar ahora (simulado): pasa a "activa" con próximo cobro en un mes; requiere tarjeta. Si estaba en prueba, la prueba termina hoy. */
export function payMembershipNow(trainerId: string): Membership {
  const m = settledMembership(trainerId);
  if (!m.cardLast4) fail("Primero guardá una tarjeta.");
  const { status } = membershipView(m);
  if (status === "activa") fail("Tu membresía ya está pagada.");
  const t = todayCR();
  if (status === "prueba") m.trialEndsOn = t;
  m.anchor = t;
  m.periods = 1;
  m.lapsed = false;
  m.cancelAtPeriodEnd = false;
  m.history.unshift({ date: t, amountUSD: MEMBERSHIP_PRICE_USD, status: "pagado" });
  commit();
  return membershipView(m);
}
/** No renovar / volver a renovar. */
export function setMembershipCancelAtPeriodEnd(trainerId: string, cancel: boolean): Membership {
  const m = settledMembership(trainerId);
  if (typeof cancel !== "boolean") fail("Ajuste inválido.");
  m.cancelAtPeriodEnd = cancel;
  commit();
  return membershipView(m);
}

// ---------- Cobros por mes ----------

/** Últimos `months` meses (1–24) incluido el actual, del más viejo al más nuevo. */
export function listMonthCollections(trainerId: string, months: number): MonthCollections[] {
  if (!Number.isInteger(months) || months < 1 || months > 24) fail("Los meses a mostrar deben ser de 1 a 24.");
  if (!owns(trainerId)) return [];
  const first = `${todayCR().slice(0, 7)}-01`;
  return Array.from({ length: months }, (_, i) => {
    const month = monthOf(addMonths(first, i - months + 1));
    const out: MonthCollections = { month, totalCRC: 0, paymentsCount: 0, byMethod: { card: 0, sinpe: 0 }, byKind: { paquete: 0, sesion_extra: 0 } };
    for (const p of paidInMonth(trainerId, month)) {
      out.totalCRC += p.amountCRC;
      out.paymentsCount += 1;
      out.byMethod[p.method] += p.amountCRC;
      out.byKind[p.kind] += p.amountCRC;
    }
    return out;
  });
}
/** Pagos confirmados de un mes con el nombre del cliente, más nuevo primero. Error si el mes no es YYYY-MM. */
export function listMonthPayments(trainerId: string, month: string): { payment: Payment; clientName: string }[] {
  if (!isValidMonth(month)) fail("El mes debe tener el formato AAAA-MM.");
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));
  return paidInMonth(trainerId, month)
    .reverse()
    .map((p) => ({ payment: { ...p }, clientName: names.get(p.clientId) ?? "" }));
}

// ---------- Banco de mensajes: elegir y quitar ----------

/** Plantillas del tipo de la sugerencia, con si están ocultas y si es la elegida ahora. */
export function listSuggestionOptions(
  trainerId: string,
  suggestionId: string,
): { template: MessageTemplate; text: string; hidden: boolean; selected: boolean }[] {
  const suggestion = suggestionOf(trainerId, suggestionId);
  const raw = rawSuggestions(trainerId).find((r) => suggestionIdOf(r) === suggestionId)!;
  // Las que calzan con el momento primero; después el resto del tipo.
  const byId = new Map(
    [...eligibleTemplates(trainerId, raw.kind, raw.context), ...listMessageTemplates(trainerId, raw.kind)].map((t) => [t.id, t]),
  );
  return [...byId.values()].map((template) => ({
    template: { ...template },
    text: fillTemplate(template.text, firstName(raw.clientName)),
    hidden: isHidden(template.id),
    selected: template.id === suggestion.templateId,
  }));
}
/** Usar esta plantilla para la sugerencia ("Otro mensaje" → elegir). Error si está oculta. */
export function chooseSuggestionTemplate(trainerId: string, suggestionId: string, templateId: string): MessageSuggestion {
  const raw = openSuggestion(trainerId, suggestionId);
  if (!listMessageTemplates(trainerId, raw.kind).some((t) => t.id === templateId)) fail("No encontramos ese mensaje.");
  if (isHidden(templateId)) fail("Ese mensaje está quitado de la rotación. Volvé a mostrarlo para usarlo.");
  db().suggestionPicks[suggestionId] = templateId;
  commit();
  return suggestionOf(trainerId, suggestionId);
}

const LAST_TEMPLATE_ERROR = "Tiene que quedar al menos un mensaje de este tipo en la rotación.";

function validateHiddenTemplates(trainerId: string, ids: string[]): void {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) fail("Ajuste inválido.");
  for (const kind of ["felicitacion", "recordatorio"] as const) {
    if (listMessageTemplates(trainerId, kind).every((t) => ids.includes(t.id))) fail(LAST_TEMPLATE_ERROR);
  }
}

/** Quitar o volver a mostrar una plantilla en la rotación. Error si se quiere ocultar la última visible de su tipo. */
export function setTemplateHidden(trainerId: string, templateId: string, hidden: boolean): void {
  requireTrainer(trainerId);
  if (typeof hidden !== "boolean") fail("Ajuste inválido.");
  const template = listMessageTemplates(trainerId).find((t) => t.id === templateId) ?? fail("No encontramos ese mensaje.");
  const settings = db().settings;
  if (hidden === isHidden(templateId)) return;
  if (!hidden) {
    settings.hiddenTemplateIds = settings.hiddenTemplateIds.filter((id) => id !== templateId);
  } else {
    const visible = listMessageTemplates(trainerId, template.kind).filter((t) => !isHidden(t.id));
    if (visible.length <= 1) fail(LAST_TEMPLATE_ERROR);
    // Las sugerencias que la tenían pasan a la siguiente visible.
    const moving = rawSuggestions(trainerId)
      .filter((raw) => raw.kind === template.kind && selectedTemplate(trainerId, raw).id === templateId)
      .map((raw) => [suggestionIdOf(raw), followingTemplate(trainerId, raw).id] as const);
    settings.hiddenTemplateIds.push(templateId);
    const picks = db().suggestionPicks;
    for (const [id, pick] of Object.entries(picks)) if (pick === templateId) delete picks[id];
    for (const [id, next] of moving) picks[id] = next;
  }
  commit();
}

// ---------- Reagendar (cliente) con límite mensual ----------

function allowanceFor(client: Client): RescheduleAllowance {
  const month = monthOf(todayCR());
  const limit = db().settings.clientReschedulesPerMonth;
  const used = db().reschedules.filter((r) => r.clientId === client.id && monthOf(r.date) === month).length;
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsOn: addMonths(`${month}-01`, 1),
    cutoffHours: db().settings.rescheduleCutoffHours,
  };
}

/** Cierre del plazo para que el cliente mueva la sesión: inicio − límite del coach (con 0, el inicio). */
const rescheduleClosesAt = (session: Session): number =>
  crInstant(session.date, session.start).getTime() - db().settings.rescheduleCutoffHours * 3_600_000;

/**
 * Por qué el cliente no puede mover esa sesión suya ahora (null = sí puede). `contact` indica si
 * tiene sentido ofrecerle escribirle al coach.
 */
function rescheduleBlockFor(client: Client, session: Session): { reason: string; contact: boolean } | null {
  const at = nowDate();
  if (session.attendance !== "sin_marcar") return { reason: "Esa sesión ya tiene la asistencia marcada.", contact: false };
  if (hasStarted(session, at)) return { reason: "Esa sesión ya empezó, así que no se puede cambiar.", contact: false };
  const coach = firstName(db().trainer.name);
  const allowance = allowanceFor(client);
  if (allowance.remaining <= 0) {
    if (allowance.limit === 0) {
      return { reason: `${coach} no permite reagendar desde la app. Escribile para cambiar tu sesión.`, contact: true };
    }
    const times = `${allowance.limit} ${allowance.limit === 1 ? "sesión" : "sesiones"}`;
    return {
      reason: `Ya reagendaste ${times} este mes, el máximo que permite ${coach}. Se renueva el ${formatDayMonth(allowance.resetsOn)}.`,
      contact: true,
    };
  }
  const hours = allowance.cutoffHours;
  if (hours > 0 && at.getTime() > rescheduleClosesAt(session)) {
    const notice = `${hours} ${hours === 1 ? "hora" : "horas"}`;
    return {
      reason: `Ya no podés reagendar esta sesión: ${coach} pide hacerlo con al menos ${notice} de anticipación. Escribile si tenés un imprevisto.`,
      contact: true,
    };
  }
  return null;
}

/** wa.me del coach (su número SINPE, el único que tiene) con el mensaje armado sobre esa sesión. */
function coachWhatsappUrl(session: Session): string {
  const digits = db().trainer.sinpePhone.replace(/\D/g, "");
  const phone = digits.length === 8 ? `506${digits}` : digits;
  const day = `${weekdayShort(weekdayOf(session.date)).toLowerCase()} ${Number(session.date.slice(8))}`;
  const text = `Hola ${firstName(db().trainer.name)}, tengo un imprevisto con mi sesión del ${day} a las ${formatTime12(session.start)}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function getRescheduleAllowance(accessToken: string): RescheduleAllowance | null {
  const client = clientByToken(accessToken);
  return client ? allowanceFor(client) : null;
}
/**
 * El cliente mueve una de sus sesiones futuras sin marcar a un espacio libre del coach.
 * Cuenta contra el cupo del mes en que se hace el cambio. Error claro si llegó al límite
 * ("Ya reagendaste 2 sesiones este mes, el máximo que permite Andrés. Se renueva el 1 de enero."),
 * si faltan menos de rescheduleCutoffHours para el inicio, si el espacio no está libre, si ya pasó o si la sesión ya empezó.
 */
export function rescheduleMySession(accessToken: string, sessionId: string, date: ISODate, start: HHMM): AgendaEntry {
  const client = requireClientByToken(accessToken);
  const session = db().sessions.find((x) => x.id === sessionId && x.clientId === client.id) ?? fail("No encontramos esa sesión.");
  const block = rescheduleBlockFor(client, session);
  if (block) fail(block.reason);
  if (!isValidDate(date)) fail("La fecha no es válida.");
  if (!isValidTime(start)) fail("La hora debe tener el formato HH:MM, por ejemplo 07:30.");
  if (crInstant(date, start).getTime() <= nowDate().getTime()) fail("Ese horario ya pasó. Elegí otro.");
  const pkg = db().packages.find((p) => p.id === session.packageId);
  if (pkg && date > pkg.expiresOn) fail("Esa fecha es después del vencimiento de tu paquete.");
  assertNotBlockedForClient(client.trainerId, date);
  assertNotReservedForOthers(client, date, start);
  const free = freeSlotsFor(client.trainerId, date, 1, client.id).some((slot) => slot.start === start);
  const clash = sessionsOf(client.trainerId).some(
    (x) => x.id !== session.id && x.date === date && overlaps(x, { start, durationMin: session.durationMin }),
  );
  if (!free || clash) fail("Ese espacio ya no está disponible. Elegí otro.");
  if (date !== session.date || start !== session.start) releaseFromRecurring(session);
  session.date = date;
  session.start = start;
  db().reschedules.push({ id: newId("rea"), clientId: client.id, sessionId: session.id, date: todayCR() });
  commit();
  return agendaEntries([session], db().sessions.filter((x) => x.clientId === client.id))[0];
}

function validateRescheduleLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 0 || limit > 10) fail("El límite de cambios por mes debe ser de 0 a 10.");
}

/** Coach: límite mensual de reagendados por cliente (0–10). */
export function setClientReschedulesPerMonth(trainerId: string, limit: number): TrainerSettings {
  requireTrainer(trainerId);
  validateRescheduleLimit(limit);
  db().settings.clientReschedulesPerMonth = limit;
  commit();
  return cloneSettings(db().settings);
}

// ---------- Progreso del cliente (coach) ----------

/** Ejercicios de las rutinas del cliente con lo que registró (pesos, series, reps), los que tienen registros primero. */
export function getClientProgress(trainerId: string, clientId: string): ExerciseProgress[] {
  const client = clientOf(trainerId, clientId);
  if (!client) return [];
  const s = db();
  const ids = new Set(
    s.routines.filter((r) => r.trainerId === trainerId && r.clientId === client.id).flatMap((r) => r.exercises.map((e) => e.exerciseId)),
  );
  const progress = [...ids].map((exerciseId): ExerciseProgress => {
    const exercise = resolveExercise(trainerId, exerciseId);
    const logs = s.weightLogs
      .filter((l) => l.clientId === client.id && l.exerciseId === exerciseId)
      .map((l) => ({ ...l }))
      .sort((a, b) => a.date.localeCompare(b.date));
    // Ante un empate, la primera vez que llegó a ese peso.
    const best = logs.reduce<ExerciseProgress["best"]>((top, l) => (!top || l.kg > top.kg ? { kg: l.kg, date: l.date } : top), null);
    return { exerciseId, name: exercise?.nameEs ?? exerciseId, muscle: exercise?.muscle ?? null, logs, best };
  });
  return progress.sort((a, b) => Number(b.logs.length > 0) - Number(a.logs.length > 0));
}

// ---------- Logo del coach ----------

/** Guarda el logo (data URL ya reducido por la UI). Valida tipo (png/jpeg/webp) y tamaño (≤ 150 KB). null lo quita. */
export function setCoachLogo(trainerId: string, dataUrl: string | null): Branding {
  requireTrainer(trainerId);
  db().settings.branding.logoDataUrl = validateLogo(dataUrl);
  commit();
  return cloneBranding();
}

// =====================================================================================
// v9 (Diego). Contrato fijado por el agente de decisiones.
// =====================================================================================

/** Días bloqueados desde `from` (incluido), por fecha ascendente. */
export function listBlockedDays(trainerId: string, from: ISODate): BlockedDay[] {
  if (!isValidDate(from)) fail("La fecha no es válida.");
  if (!owns(trainerId)) return [];
  return db()
    .blockedDays.filter((b) => b.trainerId === trainerId && b.date >= from)
    .map((b) => ({ ...b }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const MAX_BLOCK_DAYS = 60;
const MAX_BLOCK_REASON = 40;

function assertDateRange(from: ISODate, to: ISODate): void {
  if (!isValidDate(from) || !isValidDate(to)) fail("La fecha no es válida.");
  if (from > to) fail("La fecha final no puede ser antes de la inicial.");
}

/**
 * Bloquea un rango de días (from..to incluidos, máximo 60 días; no en el pasado). Ya bloqueados se
 * ignoran. Devuelve los días creados. NO cancela sesiones ya agendadas en esos días: la UI
 * avisa cuántas hay (sessionsOnDays) para que el coach las mueva o cancele.
 */
export function blockDays(trainerId: string, from: ISODate, to: ISODate, reason: string | null): BlockedDay[] {
  requireTrainer(trainerId);
  assertDateRange(from, to);
  if (from < todayCR()) fail("No podés bloquear días que ya pasaron.");
  const count = diffDays(to, from) + 1;
  if (count > MAX_BLOCK_DAYS) fail(`Podés bloquear hasta ${MAX_BLOCK_DAYS} días seguidos.`);
  if (reason !== null && typeof reason !== "string") fail("Ajuste inválido.");
  const clean = (reason ?? "").trim() || null;
  if (clean && clean.length > MAX_BLOCK_REASON) fail(`El motivo puede tener hasta ${MAX_BLOCK_REASON} caracteres.`);
  const created: BlockedDay[] = [];
  for (let i = 0; i < count; i++) {
    const date = addDays(from, i);
    if (!blockedDayOn(trainerId, date)) created.push({ id: newId("blk"), trainerId, date, reason: clean });
  }
  if (created.length > 0) {
    db().blockedDays.push(...created);
    commit();
  }
  return created.map((b) => ({ ...b }));
}

export function unblockDay(trainerId: string, blockedDayId: string): void {
  requireTrainer(trainerId);
  const s = db();
  if (!s.blockedDays.some((b) => b.id === blockedDayId && b.trainerId === trainerId)) fail("Ese día ya no está bloqueado.");
  s.blockedDays = s.blockedDays.filter((b) => b.id !== blockedDayId);
  commit();
}

/** Sesiones sin marcar del coach en esas fechas (para avisar al bloquear). */
export function sessionsOnDays(trainerId: string, from: ISODate, to: ISODate): AgendaEntry[] {
  assertDateRange(from, to);
  const all = sessionsOf(trainerId);
  return agendaEntries(all.filter((s) => s.attendance === "sin_marcar" && s.date >= from && s.date <= to).sort(bySessionTime), all);
}

/**
 * Reglas v9 que aplican las funciones existentes: listFreeSlots no ofrece días bloqueados;
 * bookSession, rescheduleMySession, rescheduleSession y addSessionForClient fallan en días
 * bloqueados ("Andrés bloqueó el 1 de enero (Feriado)." / para el coach: "Ese día está bloqueado.").
 * listAgenda incluye los días bloqueados (ver listBlockedDays) y la UI los marca.
 */

/** Número SINPE del coach para que el cliente lo copie (solo lectura). */
export function getCoachSinpeForClient(accessToken: string): { phone: string; coachName: string } {
  requireClientByToken(accessToken);
  const { sinpePhone, name } = db().trainer;
  return { phone: sinpePhone, coachName: name };
}
/** El cliente reporta un SINPE ya hecho para una sesión extra (antes solo con tarjeta). */
export async function buyExtraSessionSinpe(accessToken: string, sinpeReference: string | null, receiptDataUrl: string | null): Promise<Payment> {
  const client = requireClientByToken(accessToken);
  const pkg = currentPackage(client.id);
  if (!pkg || pkg.state !== "pagado") fail("Necesitás un paquete pagado para sumar una sesión extra.");
  const payment = addSinpePayment(client, "sesion_extra", db().extraSessionPriceCRC, sinpeReference, receiptDataUrl);
  commit();
  return { ...payment };
}

// ---------- v9 (quinto cambio): el coach registra mediciones ----------

const cloneMeasurement = (m: Measurement): Measurement => ({ ...m, values: { ...m.values } });

/**
 * Mediciones del cliente, más nueva primero. listMeasureSeries del cliente y getClientMeasureSeries
 * usan la última medición de cada mes (un punto por mes).
 */
export function listClientMeasurements(trainerId: string, clientId: string): Measurement[] {
  if (!clientOf(trainerId, clientId)) return [];
  return db()
    .measurements.filter((m) => m.clientId === clientId)
    .map(cloneMeasurement)
    .sort((a, b) => b.date.localeCompare(a.date));
}
/** Series del cliente para el gráfico del coach (mismo formato que listMeasureSeries). */
export function getClientMeasureSeries(trainerId: string, clientId: string): MeasureSeries[] {
  return clientOf(trainerId, clientId) ? measureSeriesOf(clientId) : [];
}
/**
 * Registra una medición. Fecha no futura; peso 20–300 kg, grasa 3–70 %, músculo 10–120 kg, 1 decimal.
 * Si ya hay una ese mismo día, la reemplaza.
 */
export function addMeasurement(trainerId: string, clientId: string, date: ISODate, values: Record<MeasureKey, number>): Measurement {
  const client = requireClient(trainerId, clientId);
  if (!isValidDate(date)) fail("La fecha no es válida.");
  if (date > todayCR()) fail("La fecha de la medición no puede ser futura.");
  const clean = {} as Record<MeasureKey, number>;
  for (const { key, label, unit, min, max } of MEASURES) {
    const raw: unknown = values?.[key];
    const value = typeof raw === "number" ? Math.round(raw * 10) / 10 : NaN;
    if (!(value >= min && value <= max)) fail(`${label}: ingresá un valor entre ${min} y ${max} ${unit}.`);
    clean[key] = value;
  }
  const s = db();
  let measurement = s.measurements.find((m) => m.clientId === client.id && m.date === date);
  if (measurement) {
    measurement.values = clean;
  } else {
    measurement = { id: newId("med"), clientId: client.id, date, values: clean };
    s.measurements.push(measurement);
  }
  commit();
  return cloneMeasurement(measurement);
}
export function deleteMeasurement(trainerId: string, measurementId: string): void {
  requireTrainer(trainerId);
  const s = db();
  const found = s.measurements.find((m) => m.id === measurementId);
  if (!found || !clientOf(trainerId, found.clientId)) fail("No encontramos esa medición.");
  s.measurements = s.measurements.filter((m) => m.id !== measurementId);
  commit();
}

/** Días bloqueados del coach del cliente, desde `from` (incluido) y por `days` días (1–90), sin ids. */
export function listBlockedDaysForClient(accessToken: string, from: ISODate, days: number): { date: ISODate; reason: string | null }[] {
  const client = requireClientByToken(accessToken);
  if (!isValidDate(from)) fail("La fecha no es válida.");
  if (!Number.isInteger(days) || days < 1 || days > 90) fail("Los días a mostrar deben ser de 1 a 90.");
  const to = addDays(from, days - 1);
  return listBlockedDays(client.trainerId, from)
    .filter((b) => b.date <= to)
    .map(({ date, reason }) => ({ date, reason }));
}

// =====================================================================================
// v10: horarios fijos. Contrato fijado por el agente de decisiones.
// Reglas: listFreeSlots NO ofrece a otros clientes los espacios reservados como horario fijo
// de alguien (día de la semana + hora) y agenda solas sus sesiones (materializeRecurring). Al dueño se le ofrecen con reservedForYou: true (si
// están libres). bookSession/rescheduleMySession de otro cliente en ese espacio fallan con
// "Ese horario está reservado para otro cliente.". El coach SÍ puede mover/agregar ahí.
// =====================================================================================

export interface RecurringSlotView extends RecurringSlot { clientName: string }

/** Tope de horarios fijos para paquetes "a tu ritmo" (o sin paquete). */
const MAX_RECURRING_OPEN_PACKAGE = 3;

/** Lunes primero, domingo al final; dentro del día, por hora. */
const byWeekdayTime = (a: RecurringSlot, b: RecurringSlot) =>
  ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.start.localeCompare(b.start);

const recurringOf = (clientId: string): RecurringSlot[] =>
  db()
    .recurringSlots.filter((r) => r.clientId === clientId)
    .map((r) => ({ ...r }))
    .sort(byWeekdayTime);

/** Horarios fijos del coach, por día de la semana y hora. */
export function listRecurringSlots(trainerId: string): RecurringSlotView[] {
  if (!owns(trainerId)) return [];
  const names = new Map(clientsOf(trainerId).map((c) => [c.id, c.name]));
  return db()
    .recurringSlots.filter((r) => r.trainerId === trainerId)
    .map((r) => ({ ...r, clientName: names.get(r.clientId) ?? "" }))
    .sort((a, b) => byWeekdayTime(a, b) || a.clientName.localeCompare(b.clientName, "es"));
}
/** Horarios fijos de un cliente. */
export function listClientRecurringSlots(trainerId: string, clientId: string): RecurringSlot[] {
  return clientOf(trainerId, clientId) ? recurringOf(clientId) : [];
}
/**
 * Reserva un horario fijo (y agenda solas sus sesiones). Error si la hora no es de freeSlotTimes,
 * si el día no está en workDays, si ya está reservado para otro cliente ("Ese horario ya es fijo
 * de Daniel.") o si el cliente ya tiene ese mismo horario. Máximo tantos horarios por cliente
 * como su paquete tenga por semana (si es "a tu ritmo" o no tiene paquete → 3).
 */
export function addRecurringSlot(trainerId: string, clientId: string, weekday: Weekday, start: HHMM): RecurringSlot {
  const client = requireClient(trainerId, clientId);
  const { workDays, freeSlotTimes } = db().settings;
  if (!workDays.includes(weekday)) fail("Ese día no atendés. Elegí uno de tus días de trabajo.");
  if (!freeSlotTimes.includes(start)) fail("Elegí una de las horas de tus espacios.");
  const name = firstName(client.name);
  if (recurringAt(trainerId, weekday, start, (r) => r.clientId === client.id)) fail(`${name} ya tiene ese horario.`);
  const other = recurringAt(trainerId, weekday, start, (r) => r.clientId !== client.id);
  if (other) fail(`Ese horario ya es fijo de ${firstName(clientOf(trainerId, other.clientId)?.name ?? "otro cliente")}.`);
  const max = currentPackage(client.id)?.perWeek ?? MAX_RECURRING_OPEN_PACKAGE;
  if (recurringOf(client.id).length >= max) {
    fail(`${name} puede tener hasta ${max} ${max === 1 ? "horario fijo" : "horarios fijos"} por semana. Quitá uno para cambiarlo.`);
  }
  const slot: RecurringSlot = { id: newId("fix"), trainerId, clientId: client.id, weekday, start };
  db().recurringSlots.push(slot);
  commit();
  return { ...slot };
}
// ---------- v10: faltas seguidas al horario fijo ----------

/** Faltas seguidas a partir de las que se le sugiere al coach quitar el horario fijo. */
const MISSES_TO_SUGGEST = 2;

const sessionKey = (s: Pick<Session, "date" | "start">) => `${s.date} ${s.start}`;

/** Sesiones ya marcadas del horario fijo actual del cliente, la más nueva primero. */
function fixedHistory(clientId: string): StoredSession[] {
  const slots = recurringOf(clientId);
  return db()
    .sessions.filter(
      (x) =>
        x.clientId === clientId &&
        x.attendance !== "sin_marcar" &&
        slots.some((r) => r.id === x.fromRecurring || (r.weekday === weekdayOf(x.date) && r.start === x.start)),
    )
    .sort((a, b) => bySessionTime(b, a));
}

/** Faltas seguidas más recientes desde el último "Mantener horario". */
function missStreak(clientId: string): { misses: number; latest: StoredSession | null } {
  const history = fixedHistory(clientId);
  const since = db().recurringDismissed[clientId] ?? "";
  let misses = 0;
  while (misses < history.length && history[misses].attendance === "no_asistio" && sessionKey(history[misses]) > since) misses++;
  return { misses, latest: history[0] ?? null };
}

/** "Mantener horario": la sugerencia vuelve solo si falta otras 2 veces seguidas. */
export function dismissRecurringSuggestion(trainerId: string, clientId: string): void {
  const client = requireClient(trainerId, clientId);
  const { latest } = missStreak(client.id);
  if (!latest) return;
  db().recurringDismissed[client.id] = sessionKey(latest);
  commit();
}

/** Quita el horario fijo y cancela las sesiones futuras sin marcar que agendó solo. */
export function removeRecurringSlot(trainerId: string, recurringSlotId: string): void {
  requireTrainer(trainerId);
  const s = db();
  if (!s.recurringSlots.some((r) => r.id === recurringSlotId && r.trainerId === trainerId)) fail("Ese horario fijo ya no existe.");
  const at = nowDate();
  const { clientId } = s.recurringSlots.find((r) => r.id === recurringSlotId)!;
  // Sin más horarios fijos, las faltas anteriores no cuentan si después se le reserva otro.
  const { latest } = missStreak(clientId);
  if (latest && recurringOf(clientId).length === 1) s.recurringDismissed[clientId] = sessionKey(latest);
  s.sessions = s.sessions.filter(
    (x) => !(x.fromRecurring === recurringSlotId && x.attendance === "sin_marcar" && !hasStarted(x, at)),
  );
  s.recurringSlots = s.recurringSlots.filter((r) => r.id !== recurringSlotId);
  s.recurringSkips = s.recurringSkips.filter((k) => k.slotId !== recurringSlotId);
  commit();
}
/** Horarios fijos del cliente (para mostrarle "Tu horario fijo: Lun y Vie · 6:00 a. m."). */
export function getMyRecurringSlots(accessToken: string): RecurringSlot[] {
  return recurringOf(requireClientByToken(accessToken).id);
}

// =====================================================================================
// v11: tiempo límite para reagendar. Contrato fijado por el agente de decisiones.
// rescheduleMySession falla si faltan menos de rescheduleCutoffHours para el inicio:
// "Ya no podés reagendar esta sesión: Andrés pide hacerlo con al menos 12 horas de anticipación.
//  Escribile si tenés un imprevisto." (con 0 solo falla si ya empezó). No gasta cupo.
// El coach (rescheduleSession) no tiene este límite.
// =====================================================================================

function validateRescheduleCutoff(hours: number): void {
  if (!(RESCHEDULE_CUTOFF_OPTIONS as readonly number[]).includes(hours)) {
    fail("El límite para reagendar no es una de las opciones permitidas.");
  }
}

/** Coach: fija el límite (uno de RESCHEDULE_CUTOFF_OPTIONS). */
export function setRescheduleCutoffHours(trainerId: string, hours: number): TrainerSettings {
  requireTrainer(trainerId);
  validateRescheduleCutoff(hours);
  db().settings.rescheduleCutoffHours = hours;
  commit();
  return cloneSettings(db().settings);
}
/**
 * Cliente: si puede reagendar esa sesión ahora y, si no, por qué (mismo texto del error), y hasta
 * cuándo podía (ISO date-time del cierre). Considera el límite de horas, el cupo mensual, que sea
 * suya, futura y sin marcar.
 */
export function canRescheduleMySession(
  accessToken: string,
  sessionId: string,
): { ok: true; closesAt: string } | { ok: false; reason: string; coachWhatsappUrl: string | null } {
  const client = clientByToken(accessToken);
  const session = client ? db().sessions.find((x) => x.id === sessionId && x.clientId === client.id) : undefined;
  if (!client || !session) return { ok: false, reason: "No encontramos esa sesión.", coachWhatsappUrl: null };
  const block = rescheduleBlockFor(client, session);
  if (!block) return { ok: true, closesAt: new Date(rescheduleClosesAt(session)).toISOString() };
  return { ok: false, reason: block.reason, coachWhatsappUrl: block.contact ? coachWhatsappUrl(session) : null };
}
