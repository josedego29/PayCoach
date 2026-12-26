// Repositorio en memoria con respaldo en localStorage (clave flexivo-demo-v11).
// Toda lectura de datos de un entrenador filtra por trainerId (simula RLS de Supabase).

import {
  addDays,
  computeProgress,
  crDate,
  crInstant,
  deductsOnNoShow,
  diffDays,
  evaluateStatus,
  hasStarted,
  overlaps,
  weekdayOf,
} from "@/lib/domain/logic";
import type {
  BlockedDay,
  Client,
  ClientPackage,
  ClientSummary,
  ExerciseVideo,
  ISODate,
  ISODateTime,
  LibraryExercise,
  PackageProgress,
  Payment,
  PaymentFees,
  Routine,
  RoutineExerciseInput,
  Session,
} from "@/lib/domain/types";
import { MUSCLE_GROUPS } from "@/lib/domain/types";
import { equipmentOptions as baseEquipment, findExercise, searchLibrary } from "@/lib/exercises/library";
import { buildSeed } from "@/lib/store/seed";
import { STORAGE_KEY, STORAGE_VERSION, newId, type StoreState, type StoredRoutine, type StoredSession } from "@/lib/store/state";

export { newId, STORAGE_KEY };

/** localStorage del navegador, o null (prerender / servidor / pruebas sin él). */
export function getStorage(): Storage | null {
  try {
    const w = (globalThis as { window?: { localStorage?: Storage } }).window;
    return w?.localStorage ?? null;
  } catch {
    return null;
  }
}

let state: StoreState | null = null;
let version = 0;
const listeners = new Set<() => void>();

interface PersistedState extends Omit<StoreState, "processedEvents"> {
  processedEvents: string[];
}

function serialize(s: StoreState): string {
  const persisted: PersistedState = { ...s, processedEvents: [...s.processedEvents] };
  return JSON.stringify({ v: STORAGE_VERSION, state: persisted });
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function deserialize(raw: string): StoreState | null {
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; state?: Partial<PersistedState> };
    const p = parsed?.state;
    if (parsed?.v !== STORAGE_VERSION || !p || typeof p !== "object") return null;
    const arrays = [
      p.offers, p.clients, p.packages, p.payments, p.sessions, p.sentMessages, p.customTemplates,
      p.routines, p.favorites, p.customExercises, p.measurements, p.weightLogs, p.reschedules, p.blockedDays, p.recurringSlots, p.recurringSkips, p.processedEvents,
    ];
    if (!arrays.every(Array.isArray)) return null;
    if (!isObject(p.trainer) || !isObject(p.settings) || !isObject(p.settings.branding)) return null;
    if (!Array.isArray(p.settings.hiddenTemplateIds) || !Number.isInteger(p.settings.clientReschedulesPerMonth)) return null;
    if (!Number.isInteger(p.settings.rescheduleCutoffHours)) return null;
    if (!isObject(p.membership) || !Array.isArray(p.membership.history)) return null;
    if (!isObject(p.suggestionPicks) || !isObject(p.exerciseVideos) || !isObject(p.cardIntents) || !isObject(p.recurringDismissed)) return null;
    if (!Number.isInteger(p.clockOffsetDays) || typeof p.activeClientId !== "string") return null;
    if (p.frozenTime !== null && typeof p.frozenTime !== "string") return null;
    if (typeof p.extraSessionPriceCRC !== "number") return null;
    return { ...(p as unknown as StoreState), processedEvents: new Set(p.processedEvents) };
  } catch {
    return null;
  }
}

/** Lo último que quedó guardado (o se cargó): a esto se vuelve si no hay espacio. */
let lastSaved: string | null = null;

const QUOTA_ERRORS = ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"];
export const QUOTA_MESSAGE = "No hay espacio en este teléfono para guardar el comprobante. Probá con una foto más liviana.";

/** false solo si no hubo espacio. Otros fallos (modo privado) dejan el demo en memoria. */
function save(s: StoreState): boolean {
  const storage = getStorage();
  if (!storage) return true;
  try {
    const raw = serialize(s);
    storage.setItem(STORAGE_KEY, raw);
    lastSaved = raw;
  } catch (error) {
    return !QUOTA_ERRORS.includes((error as { name?: string } | null)?.name ?? "");
  }
  return true;
}

/** Estado actual. Carga perezosa desde localStorage; si no hay o está corrupto, semilla. */
export function db(): StoreState {
  if (state) return state;
  const raw = getStorage()?.getItem(STORAGE_KEY);
  const loaded = raw ? deserialize(raw) : null;
  if (loaded) {
    state = loaded;
    lastSaved = raw ?? null;
    // Pasó el tiempo desde la última vez: el horario fijo puede tener fechas nuevas.
    if (materializeRecurring()) save(state);
  } else {
    // Semilla nueva: se guarda de una vez para que ids y tokens (link del cliente, rutinas)
    // sigan siendo los mismos al recargar.
    state = buildSeed(new Date());
    materializeRecurring();
    save(state);
  }
  return state;
}

function notify(): void {
  version++;
  for (const l of [...listeners]) l();
}

/** Guarda sin avisar a suscriptores: para ajustes que se calculan al leer (cobros de membresía). */
export function persist(): void {
  save(db());
}

/**
 * Llamar después de CADA mutación: guarda en localStorage, sube la versión y avisa a suscriptores.
 * Sin espacio: deshace el cambio (vuelve a lo último guardado) y lanza Error. Si nunca se pudo
 * guardar nada, el demo sigue en memoria.
 */
export function commit(): void {
  materializeRecurring();
  if (!save(db()) && lastSaved !== null) {
    state = deserialize(lastSaved);
    throw new Error(QUOTA_MESSAGE);
  }
  notify();
}

export function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function storeVersion(): number {
  return version;
}

/** Recarga la semilla (relativa a hoy), el reloj real y la hora real. */
export function resetStore(): void {
  state = buildSeed(new Date());
  try {
    getStorage()?.removeItem(STORAGE_KEY);
    lastSaved = null;
  } catch {
    // ignorar
  }
  commit();
}

// ---------- Reloj ----------

/** Reloj del dispositivo + desfase de días; con hora congelada, la hora del día de Costa Rica es esa. */
export function nowDate(): Date {
  const s = db();
  const base = new Date(Date.now() + s.clockOffsetDays * 86_400_000);
  return s.frozenTime ? crInstant(crDate(base), s.frozenTime) : base;
}
export function nowISO(): ISODateTime {
  return nowDate().toISOString();
}
export function todayCR(): ISODate {
  return crDate(nowDate());
}

// ---------- Lecturas filtradas por entrenador ----------

export const owns = (trainerId: string): boolean => db().trainer.id === trainerId;

export const clientsOf = (trainerId: string): Client[] => (owns(trainerId) ? db().clients.filter((c) => c.trainerId === trainerId) : []);
export const paymentsOf = (trainerId: string): Payment[] => (owns(trainerId) ? db().payments.filter((p) => p.trainerId === trainerId) : []);
export const sessionsOf = (trainerId: string): Session[] => (owns(trainerId) ? db().sessions.filter((s) => s.trainerId === trainerId) : []);

export function clientOf(trainerId: string, clientId: string): Client | undefined {
  return clientsOf(trainerId).find((c) => c.id === clientId);
}
export function paymentOf(trainerId: string, paymentId: string): Payment | undefined {
  return paymentsOf(trainerId).find((p) => p.id === paymentId);
}
export function sessionOf(trainerId: string, sessionId: string): Session | undefined {
  return sessionsOf(trainerId).find((s) => s.id === sessionId);
}
/** Lookup por token del enlace del cliente (única entrada sin trainerId). */
export function clientByToken(token: string): Client | undefined {
  return token ? db().clients.find((c) => c.accessToken === token) : undefined;
}

// ---------- Paquetes, progreso y estado ----------

/** Paquete actual: el último pagado; si no hay, el último con SINPE pendiente; si no, null. */
export function currentPackage(clientId: string): ClientPackage | null {
  const mine = db().packages.filter((p) => p.clientId === clientId);
  for (let i = mine.length - 1; i >= 0; i--) if (mine[i].state === "pagado") return mine[i];
  for (let i = mine.length - 1; i >= 0; i--) if (mine[i].state === "pendiente_sinpe") return mine[i];
  return null;
}

export function progressOf(pkg: ClientPackage): PackageProgress {
  return computeProgress(pkg, db().sessions.filter((s) => s.packageId === pkg.id));
}

/** Día bloqueado del coach en esa fecha, o null. */
export function blockedDayOn(trainerId: string, date: ISODate): BlockedDay | null {
  return db().blockedDays.find((b) => b.trainerId === trainerId && b.date === date) ?? null;
}

/** SINPE reportado y sin confirmar, o null. */
export function pendingSinpeOf(clientId: string): Payment | null {
  return db().payments.find((p) => p.clientId === clientId && p.method === "sinpe" && p.status === "pending_confirmation") ?? null;
}

export function deductsFor(client: Client): boolean {
  return deductsOnNoShow(client.deductOnNoShow, db().settings.deductOnNoShow);
}

export function summaryOf(client: Client): ClientSummary {
  const pkg = currentPackage(client.id);
  const progress = pkg ? progressOf(pkg) : null;
  const awaiting = pendingSinpeOf(client.id);
  const { status, detail } = evaluateStatus({ pkg, progress, awaitingSinpe: awaiting !== null, today: todayCR() });
  // Lo que cuesta renovar HOY el mismo paquete (precio vigente de la oferta con esas sesiones),
  // para que el monto que ve el coach coincida con lo que se cobra al renovar.
  const sameOffer = pkg ? db().offers.find((o) => o.trainerId === client.trainerId && o.sessions === pkg.sessions) : undefined;
  const due = status === "al_dia" || awaiting ? 0 : (sameOffer?.priceCRC ?? pkg?.priceCRC ?? db().offers[0]?.priceCRC ?? 0);
  return { client, pkg, progress, status, statusDetail: detail, amountDueCRC: due };
}

/**
 * Activa un paquete pagado: empieza hoy; si el paquete anterior seguía vigente, sus sesiones sin
 * usar se suman como extraSessions y sus sesiones agendadas pasan al nuevo.
 */
export function activatePackage(pkg: ClientPackage): void {
  const s = db();
  const today = todayCR();
  const previous = [...s.packages].reverse().find((p) => p.clientId === pkg.clientId && p.state === "pagado" && p.id !== pkg.id);
  const span = Math.max(1, diffDays(pkg.expiresOn, pkg.startDate) + 1);
  let carry = 0;
  if (previous && previous.expiresOn >= today) {
    carry = progressOf(previous).remaining;
    if (carry > 0) {
      const now = nowDate();
      for (const session of s.sessions) {
        if (session.packageId === previous.id && session.attendance === "sin_marcar" && !hasStarted(session, now)) {
          session.packageId = pkg.id;
        }
      }
    }
  }
  pkg.startDate = today;
  pkg.expiresOn = addDays(today, span - 1);
  pkg.extraSessions += carry;
  pkg.state = "pagado";
}

/** De los pagos confirmados solo conservan comprobante los más recientes (cuota de localStorage). */
const KEPT_RECEIPTS = 5;
function pruneReceipts(): void {
  db()
    .payments.filter((p) => p.status === "paid" && p.receiptDataUrl)
    .sort((a, b) => (b.confirmedAt ?? "").localeCompare(a.confirmedAt ?? "") || b.createdAt.localeCompare(a.createdAt))
    .slice(KEPT_RECEIPTS)
    .forEach((p) => (p.receiptDataUrl = null));
}

/** Marca un pago como cobrado y aplica su efecto (paquete nuevo o sesión extra). */
export function settlePaid(payment: Payment, fees: PaymentFees | null, reference?: string): void {
  const s = db();
  payment.status = "paid";
  payment.confirmedAt = nowISO();
  if (fees) payment.fees = fees;
  if (reference) payment.reference = reference;
  const intent = s.cardIntents[payment.id];
  if (payment.kind === "sesion_extra") {
    const pkg = currentPackage(payment.clientId);
    if (pkg) pkg.extraSessions += 1;
  } else {
    let pkg = s.packages.find((p) => p.paymentId === payment.id);
    if (!pkg) {
      const offer = s.offers.find((o) => o.id === intent?.offerId);
      if (!offer) throw new Error("No encontramos el paquete de este pago.");
      const today = todayCR();
      pkg = {
        id: newId("pkg"),
        trainerId: payment.trainerId,
        clientId: payment.clientId,
        sessions: offer.sessions,
        perWeek: offer.perWeek,
        priceCRC: offer.priceCRC,
        extraSessions: 0,
        startDate: today,
        expiresOn: addDays(today, offer.weeks * 7 - 1),
        paymentId: payment.id,
        state: "pendiente_sinpe",
      };
      s.packages.push(pkg);
    }
    activatePackage(pkg);
  }
  delete s.cardIntents[payment.id];
  pruneReceipts();
}

// ---------- Ejercicios y rutinas ----------

/** Ejercicio de la biblioteca o propio del coach, con el video que ve este coach. */
export function resolveExercise(trainerId: string, exerciseId: string): LibraryExercise | null {
  if (!owns(trainerId)) return null;
  const s = db();
  const base = findExercise(exerciseId);
  const found: LibraryExercise | undefined = base ? { ...base, source: "biblioteca" } : s.customExercises.find((e) => e.id === exerciseId);
  if (!found) return null;
  const video: ExerciseVideo | null = s.exerciseVideos[exerciseId] ?? found.video ?? null;
  return { ...found, video };
}

export function allExercises(trainerId: string): LibraryExercise[] {
  if (!owns(trainerId)) return [];
  const s = db();
  const base = searchLibrary({}).map((e) => resolveExercise(trainerId, e.id)!);
  const custom = s.customExercises.map((e) => resolveExercise(trainerId, e.id)!);
  return [...base, ...custom].sort((a, b) => a.nameEs.localeCompare(b.nameEs, "es"));
}

export function equipmentOptionsOf(trainerId: string): string[] {
  if (!owns(trainerId)) return [];
  const set = new Set(baseEquipment());
  for (const e of db().customExercises) set.add(e.equipment);
  return [...set].sort((a, b) => a.localeCompare(b, "es"));
}

/** Copia del ejercicio con tipo de ejecución completo (datos sin `technique` = "serie"). */
export function withTechnique(e: RoutineExerciseInput): RoutineExerciseInput {
  return { ...e, technique: e.technique ?? "serie", group: e.group ?? null };
}

export function toRoutine(r: StoredRoutine): Routine {
  return {
    id: r.id,
    trainerId: r.trainerId,
    clientId: r.clientId,
    name: r.name,
    weekdays: [...r.weekdays],
    fromFavoriteId: r.fromFavoriteId,
    exercises: r.exercises.map((e) => {
      const lib = resolveExercise(r.trainerId, e.exerciseId);
      return {
        ...withTechnique(e),
        name: lib?.nameEs ?? e.exerciseId,
        muscle: lib?.muscle ?? null,
        equipment: lib?.equipment ?? null,
        instructions: lib ? [...lib.instructions] : [],
        video: lib?.video ?? null,
      };
    }),
  };
}

export const isMuscle = (m: unknown): boolean => (MUSCLE_GROUPS as readonly unknown[]).includes(m);

// ---------- Sesiones y horario fijo ----------

/** Crea (sin guardar) la sesión nueva, con la rutina del día si tiene una. */
export function addStoredSession(client: Client, pkg: ClientPackage, date: ISODate, start: string, durationMin: number): StoredSession {
  const routine = db().routines.find((r) => r.clientId === client.id && r.weekdays.includes(weekdayOf(date))) ?? null;
  const session: StoredSession = {
    id: newId("ses"),
    trainerId: client.trainerId,
    clientId: client.id,
    packageId: pkg.id,
    date,
    start,
    durationMin,
    routineId: routine?.id ?? null,
    focus: routine?.name ?? "Entrenamiento",
    attendance: "sin_marcar",
    deducted: false,
  };
  db().sessions.push(session);
  return session;
}

/** Cuántos días hacia adelante (contando hoy) agenda el horario fijo. */
const RECURRING_DAYS_AHEAD = 28;

/**
 * Agenda solas las sesiones de los horarios fijos: desde hoy (si la hora no pasó) hasta el
 * vencimiento del paquete pagado y a lo sumo 4 semanas, sin pasar las que quedan por agendar.
 * Salta días bloqueados (y quita las automáticas que quedaron en uno), días no laborables,
 * fechas canceladas o movidas y horas ocupadas. Es idempotente. Devuelve si cambió algo.
 */
export function materializeRecurring(): boolean {
  const s = db();
  const at = nowDate();
  const before = s.sessions.length;
  s.sessions = s.sessions.filter(
    (x) => !(x.fromRecurring && x.attendance === "sin_marcar" && !hasStarted(x, at) && blockedDayOn(x.trainerId, x.date)),
  );
  let changed = s.sessions.length !== before;
  const today = todayCR();
  const { workDays, sessionMinutes: durationMin } = s.settings;
  for (const client of s.clients) {
    const slots = s.recurringSlots.filter((r) => r.clientId === client.id).sort((a, b) => a.start.localeCompare(b.start));
    const pkg = slots.length ? currentPackage(client.id) : null;
    if (!pkg || pkg.state !== "pagado") continue;
    let toBook = progressOf(pkg).toBook;
    for (let i = 0; i < RECURRING_DAYS_AHEAD && toBook > 0; i++) {
      const date = addDays(today, i);
      if (date > pkg.expiresOn) break;
      const weekday = weekdayOf(date);
      if (!workDays.includes(weekday) || blockedDayOn(client.trainerId, date)) continue;
      for (const slot of slots) {
        if (toBook <= 0 || slot.weekday !== weekday || crInstant(date, slot.start).getTime() <= at.getTime()) continue;
        if (s.recurringSkips.some((k) => k.slotId === slot.id && k.date === date)) continue;
        const busy = { start: slot.start, durationMin };
        if (s.sessions.some((x) => x.trainerId === client.trainerId && x.date === date && overlaps(x, busy))) continue;
        addStoredSession(client, pkg, date, slot.start, durationMin).fromRecurring = slot.id;
        toBook--;
        changed = true;
      }
    }
  }
  return changed;
}
