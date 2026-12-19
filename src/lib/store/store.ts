// Repositorio en memoria con respaldo en localStorage. Toda lectura de datos de un
// entrenador filtra por trainerId (simula RLS de Supabase).

import { addDays, addMonths, crDate, extendCoverage, computeFees } from "@/lib/domain/logic";
import { findExercise } from "@/lib/exercises/library";
import type {
  Client,
  ClientSettings,
  ISODate,
  ISODateTime,
  Measurement,
  Payment,
  Plan,
  Reminder,
  Routine,
  RoutineExerciseInput,
  ScheduleSlot,
  Trainer,
  Weekday,
  ExerciseVideo,
} from "@/lib/domain/types";

/** "3 × 10" (+ " · 60 s descanso" si hay restSec). */
export function buildPrescription(e: Pick<RoutineExerciseInput, "sets" | "reps" | "restSec">): string {
  return `${e.sets} × ${e.reps}${e.restSec ? ` · ${e.restSec} s descanso` : ""}`;
}

export interface StoredReminder extends Reminder {
  /** Periodo de cobro del cliente al enviarse; se incrementa al confirmar un pago. */
  period: number;
}

export interface CheckoutSessionRecord {
  sessionId: string;
  trainerId: string;
  clientId: string;
  merchantAccountId: string;
  amountCRC: number;
  method: "card" | "sinpe";
  description: string;
  returnUrl: string;
  status: "open" | "completed" | "failed";
}

export interface StoreState {
  trainers: Trainer[];
  plans: Plan[];
  clients: Client[];
  payments: Payment[];
  reminders: StoredReminder[];
  periods: Record<string, number>;
  processedEvents: Set<string>;
  checkoutSessions: Map<string, CheckoutSessionRecord>;
  clockOffsetDays: number;
  scheduleSlots: ScheduleSlot[];
  routines: Routine[];
  /** Ejercicios de cada rutina con sets/reps/descanso separados (id de rutina → lista), para editar. */
  routineInputs: Record<string, RoutineExerciseInput[]>;
  measurements: Measurement[];
  clientSettings: ClientSettings[];
  /** Videos que pegó cada coach (trainerId → exerciseId → video). */
  exerciseVideos: Record<string, Record<string, ExerciseVideo>>;
}

export const STORAGE_KEY = "paycoach-demo-v4";
export const TRAINER_KEY = "paycoach-demo-trainer";
export const CLIENT_KEY = "paycoach-demo-client";
const STORAGE_VERSION = 4;

export function newId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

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

interface PersistedState extends Omit<StoreState, "processedEvents" | "checkoutSessions"> {
  processedEvents: string[];
  checkoutSessions: [string, CheckoutSessionRecord][];
}

function serialize(s: StoreState): string {
  const persisted: PersistedState = {
    ...s,
    processedEvents: [...s.processedEvents],
    checkoutSessions: [...s.checkoutSessions.entries()],
  };
  return JSON.stringify({ v: STORAGE_VERSION, state: persisted });
}

function deserialize(raw: string): StoreState | null {
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; state?: Partial<PersistedState> };
    const p = parsed?.state;
    if (parsed?.v !== STORAGE_VERSION || !p || typeof p !== "object") return null;
    const arrays = [p.trainers, p.plans, p.clients, p.payments, p.reminders, p.processedEvents, p.checkoutSessions, p.scheduleSlots, p.routines, p.measurements, p.clientSettings];
    if (!arrays.every(Array.isArray)) return null;
    if (typeof p.periods !== "object" || p.periods === null || Array.isArray(p.periods)) return null;
    if (!Number.isInteger(p.clockOffsetDays)) return null;
    if (typeof p.routineInputs !== "object" || p.routineInputs === null || Array.isArray(p.routineInputs)) return null;
    const ev = p.exerciseVideos;
    if (typeof ev !== "object" || ev === null || Array.isArray(ev)) return null;
    return {
      exerciseVideos: ev,
      trainers: p.trainers!,
      plans: p.plans!,
      clients: p.clients!,
      payments: p.payments!,
      reminders: p.reminders!,
      periods: p.periods,
      processedEvents: new Set(p.processedEvents),
      checkoutSessions: new Map(p.checkoutSessions),
      clockOffsetDays: p.clockOffsetDays as number,
      scheduleSlots: p.scheduleSlots!,
      routines: p.routines!,
      routineInputs: p.routineInputs,
      measurements: p.measurements!,
      clientSettings: p.clientSettings!,
    };
  } catch {
    return null;
  }
}

function save(s: StoreState): void {
  try {
    getStorage()?.setItem(STORAGE_KEY, serialize(s));
  } catch {
    // Cuota llena o modo privado: el demo sigue en memoria.
  }
}

/** Estado actual. Carga perezosa desde localStorage; si no hay o está corrupto, semilla. */
export function db(): StoreState {
  if (state) return state;
  const raw = getStorage()?.getItem(STORAGE_KEY);
  state = (raw ? deserialize(raw) : null) ?? buildSeed(new Date());
  return state;
}

function notify(): void {
  version++;
  for (const l of [...listeners]) l();
}

/** Llamar después de CADA mutación: guarda en localStorage, sube la versión y avisa a suscriptores. */
export function commit(): void {
  save(db());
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

/** Recarga la semilla y el reloj real; borra el guardado y el entrenador activo. */
export function resetStore(): void {
  state = buildSeed(new Date());
  try {
    const storage = getStorage();
    storage?.removeItem(STORAGE_KEY);
    storage?.removeItem(TRAINER_KEY);
    storage?.removeItem(CLIENT_KEY);
  } catch {
    // ignorar
  }
  commit();
}

// ---------- Reloj ----------

export function nowDate(): Date {
  return new Date(Date.now() + db().clockOffsetDays * 86_400_000);
}
export function nowISO(): ISODateTime {
  return nowDate().toISOString();
}
export function todayCR(): ISODate {
  return crDate(nowDate());
}

// ---------- Lecturas filtradas por entrenador ----------

export const plansOf = (trainerId: string) => db().plans.filter((p) => p.trainerId === trainerId);
export const clientsOf = (trainerId: string) => db().clients.filter((c) => c.trainerId === trainerId);
export const paymentsOf = (trainerId: string) => db().payments.filter((p) => p.trainerId === trainerId);

export function planOf(trainerId: string, planId: string): Plan | undefined {
  return db().plans.find((p) => p.trainerId === trainerId && p.id === planId);
}
export function clientOf(trainerId: string, clientId: string): Client | undefined {
  return db().clients.find((c) => c.trainerId === trainerId && c.id === clientId);
}
export function paymentOf(trainerId: string, paymentId: string): Payment | undefined {
  return db().payments.find((p) => p.trainerId === trainerId && p.id === paymentId);
}
export function remindersOf(trainerId: string, clientId: string): StoredReminder[] {
  return db().reminders.filter((r) => r.trainerId === trainerId && r.clientId === clientId);
}
export function periodRemindersOf(trainerId: string, clientId: string): StoredReminder[] {
  const period = db().periods[clientId] ?? 0;
  return remindersOf(trainerId, clientId).filter((r) => r.period === period);
}

export const slotsOf = (trainerId: string) => db().scheduleSlots.filter((x) => x.trainerId === trainerId);

export function defaultSettingsFor(client: Pick<Client, "id" | "preferredMethod">): ClientSettings {
  return { clientId: client.id, paymentReminders: true, sessionReminders: true, preferredMethod: client.preferredMethod };
}

/** Lookup por token del enlace del cliente (única entrada sin trainerId). */
export function clientByToken(token: string): Client | undefined {
  return db().clients.find((c) => c.accessToken === token);
}

/** Aplica un pago confirmado al cliente: extiende cobertura y abre un nuevo periodo de cobro. */
export function applyPaidCoverage(trainerId: string, clientId: string): Client {
  const client = clientOf(trainerId, clientId);
  const plan = client && planOf(trainerId, client.planId);
  if (!client || !plan) throw new Error("Cliente no encontrado.");
  Object.assign(client, extendCoverage(client, plan, todayCR()));
  db().periods[clientId] = (db().periods[clientId] ?? 0) + 1;
  return client;
}

// ---------- Semilla ----------

function buildSeed(now: Date): StoreState {
  const today = crDate(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  const createdAt = (daysAgo: number): ISODateTime => new Date(now.getTime() - daysAgo * 86_400_000).toISOString();

  /** Instante a las 12:00 CR de hoy-N, acotado al mes en curso y a "ahora". */
  const paidAt = (daysAgo: number): ISODateTime => {
    let date = addDays(today, -daysAgo);
    if (date < monthStart) date = monthStart;
    const at = new Date(`${date}T12:00:00-06:00`);
    return (at > now ? now : at).toISOString();
  };

  const trainers: Trainer[] = [
    { id: "trainer_andres", name: "Andrés Mora", sinpePhone: "8888-1111", tier: "paid", merchantAccountId: "acct_mock_andres" },
    { id: "trainer_sofia", name: "Sofía Jiménez", sinpePhone: "8888-2222", tier: "free", merchantAccountId: null },
  ];

  const plans: Plan[] = [
    { id: "plan_andres_mensual", trainerId: "trainer_andres", name: "Mensualidad 3x semana", kind: "monthly", priceCRC: 35000, sessionCount: null },
    { id: "plan_andres_paquete", trainerId: "trainer_andres", name: "Paquete 10 sesiones", kind: "sessions", priceCRC: 60000, sessionCount: 10 },
    { id: "plan_sofia_mensual", trainerId: "trainer_sofia", name: "Mensualidad", kind: "monthly", priceCRC: 25000, sessionCount: null },
  ];

  const clients: Client[] = [];
  const payments: Payment[] = [];

  const addClient = (
    key: string,
    trainerId: string,
    name: string,
    whatsapp: string,
    planId: string,
    preferredMethod: Client["preferredMethod"],
    coverage: { paidThrough?: ISODate | null; sessionsRemaining?: number | null },
    daysAgoCreated = 60,
  ): Client => {
    const gateway = preferredMethod !== "sinpe_manual";
    const client: Client = {
      id: `client_${key}`,
      trainerId,
      name,
      whatsapp,
      planId,
      accessToken: globalThis.crypto.randomUUID(),
      preferredMethod,
      paidThrough: coverage.paidThrough ?? null,
      sessionsRemaining: coverage.sessionsRemaining ?? null,
      gatewayCustomerId: gateway ? `cus_mock_${key}` : null,
      gatewaySubscriptionId: null,
      createdAt: createdAt(daysAgoCreated),
    };
    clients.push(client);
    return client;
  };

  const addPaid = (client: Client, plan: Plan, daysAgo: number, method: Payment["method"], reference: string) => {
    const at = paidAt(daysAgo);
    payments.push({
      id: newId("pay"),
      trainerId: client.trainerId,
      clientId: client.id,
      amountCRC: plan.priceCRC,
      method,
      status: "paid",
      reference,
      fees: method === "sinpe_manual" ? null : computeFees(plan.priceCRC),
      createdAt: at,
      confirmedAt: at,
    });
  };

  const [mensual, paquete, sofiaPlan] = plans;

  // Andrés Mora
  const ana = addClient("ana", "trainer_andres", "Ana Rojas", "+50688881001", mensual.id, "card", { paidThrough: addDays(today, 18) });
  const carlos = addClient("carlos", "trainer_andres", "Carlos Vargas", "+50688881002", mensual.id, "sinpe_gateway", { paidThrough: addDays(today, 9) });
  const daniela = addClient("daniela", "trainer_andres", "Daniela Solís", "+50688881003", mensual.id, "card", { paidThrough: addDays(today, 2) });
  const esteban = addClient("esteban", "trainer_andres", "Esteban Quirós", "+50688881004", mensual.id, "sinpe_manual", { paidThrough: addDays(today, 3) });
  const fernanda = addClient("fernanda", "trainer_andres", "Fernanda Castro", "+50688881005", mensual.id, "card", { paidThrough: addDays(today, -4) });
  const gabriel = addClient("gabriel", "trainer_andres", "Gabriel Chaves", "+50688881006", mensual.id, "sinpe_manual", { paidThrough: addDays(today, -9) });
  const hugo = addClient("hugo", "trainer_andres", "Hugo Jiménez", "+50688881007", paquete.id, "sinpe_gateway", { sessionsRemaining: 1 });

  addPaid(ana, mensual, 12, "card", "ch_mock_seed_ana");
  addPaid(carlos, mensual, 8, "sinpe_gateway", "SINPE90210001");
  addPaid(daniela, mensual, 5, "card", "ch_mock_seed_daniela");
  addPaid(esteban, mensual, 3, "sinpe_manual", "SINPE55120044");
  addPaid(hugo, paquete, 6, "card", "ch_mock_seed_hugo");
  void fernanda;

  // SINPE manual esperando confirmación (Gabriel)
  payments.push({
    id: newId("pay"),
    trainerId: "trainer_andres",
    clientId: gabriel.id,
    amountCRC: mensual.priceCRC,
    method: "sinpe_manual",
    status: "pending_confirmation",
    reference: "SINPE48213977",
    fees: null,
    createdAt: new Date(now.getTime() - 3_600_000).toISOString(),
    confirmedAt: null,
  });

  // Sofía Jiménez (plan gratis, 3 clientes = límite)
  const marta = addClient("marta", "trainer_sofia", "Marta Fallas", "+50688882001", sofiaPlan.id, "sinpe_manual", { paidThrough: addDays(today, 12) });
  addClient("pablo", "trainer_sofia", "Pablo Araya", "+50688882002", sofiaPlan.id, "sinpe_manual", { paidThrough: addDays(today, 1) });
  addClient("rosa", "trainer_sofia", "Rosa Villalobos", "+50688882003", sofiaPlan.id, "sinpe_manual", { paidThrough: addDays(today, -3) });
  addPaid(marta, sofiaPlan, 7, "sinpe_manual", "SINPE77100231");

  // ---------- v3: historia de pagos, horarios, rutinas, medidas y ajustes ----------

  const monthStartOf = (k: number) => addMonths(monthStart, -k);
  const addHistory = (client: Client, plan: Plan, k: number, day: number, amount: number) => {
    const first = monthStartOf(k);
    const dim = Number(addDays(addMonths(first, 1), -1).slice(8));
    const date = addDays(first, Math.min(day, dim) - 1);
    const at = new Date(`${date}T12:00:00-06:00`).toISOString();
    const method = client.preferredMethod;
    payments.push({
      id: newId("pay"),
      trainerId: client.trainerId,
      clientId: client.id,
      amountCRC: amount,
      method,
      status: "paid",
      reference: method === "card" ? `ch_mock_hist_${client.id.slice(7)}_${k}` : `SINPE${6000000 + k * 1000 + clients.indexOf(client)}`,
      fees: method === "sinpe_manual" ? null : computeFees(amount),
      createdAt: at,
      confirmedAt: at,
    });
    void plan;
  };

  // Andrés: del más viejo (k = 5) al más reciente (k = 1). Totales ≈ 180k, 200k, 210k, 240k, 260k.
  const andresClients = [ana, carlos, daniela, esteban, fernanda, gabriel, hugo];
  const andresMonths: { k: number; amounts: number[] }[] = [
    { k: 5, amounts: [30000, 30000, 30000, 30000, 30000, 30000] },
    { k: 4, amounts: [35000, 35000, 35000, 35000, 30000, 30000] },
    { k: 3, amounts: [35000, 35000, 35000, 35000, 35000, 35000] },
    { k: 2, amounts: [35000, 35000, 35000, 35000, 35000, 35000, 30000] },
    { k: 1, amounts: [35000, 35000, 35000, 35000, 35000, 35000, 50000] },
  ];
  for (const { k, amounts } of andresMonths) {
    amounts.forEach((amount, i) => addHistory(andresClients[i], i === 6 ? paquete : mensual, k, i === 0 ? 1 : 2 + i * 4, amount));
  }
  const sofiaClients = clients.filter((c) => c.trainerId === "trainer_sofia");
  const sofiaMonths: { k: number; payers: number }[] = [
    { k: 5, payers: 1 },
    { k: 4, payers: 2 },
    { k: 3, payers: 2 },
    { k: 2, payers: 3 },
    { k: 1, payers: 3 },
  ];
  for (const { k, payers } of sofiaMonths) {
    for (let i = 0; i < payers; i++) addHistory(sofiaClients[i], sofiaPlan, k, i === 0 ? 1 : 3 + i * 5, sofiaPlan.priceCRC);
  }

  // Horarios: Andrés tiene 3 sesiones cada día de la semana (0 = domingo).
  const scheduleSlots: ScheduleSlot[] = [];
  const addSlots = (client: Client, entries: [Weekday, string, number, string][]) => {
    for (const [weekday, start, durationMin, location] of entries) {
      scheduleSlots.push({ id: newId("slot"), trainerId: client.trainerId, clientId: client.id, weekday, start, durationMin, location });
    }
  };
  const GYM = "Gimnasio Sabana";
  const PARK = "Parque La Paz";
  const VIRTUAL = "Virtual";
  addSlots(ana, [[1, "06:00", 60, GYM], [3, "07:30", 60, GYM], [5, "17:30", 60, PARK]]);
  addSlots(carlos, [[1, "07:30", 60, GYM], [3, "17:30", 60, GYM], [6, "07:00", 60, PARK]]);
  addSlots(daniela, [[1, "17:30", 60, GYM], [4, "06:30", 60, GYM], [6, "08:30", 60, PARK]]);
  addSlots(esteban, [[2, "06:30", 60, GYM], [4, "18:00", 60, GYM], [6, "10:00", 60, PARK]]);
  addSlots(fernanda, [[2, "18:00", 60, GYM], [4, "19:00", 45, VIRTUAL], [0, "08:00", 60, PARK]]);
  addSlots(gabriel, [[2, "19:00", 60, GYM], [5, "06:00", 60, GYM], [0, "09:30", 60, PARK]]);
  addSlots(hugo, [[3, "06:00", 45, GYM], [5, "07:30", 45, GYM], [0, "11:00", 60, PARK]]);
  const pablo = clients.find((c) => c.id === "client_pablo")!;
  const rosa = clients.find((c) => c.id === "client_rosa")!;
  addSlots(marta, [[1, "06:30", 60, "Gimnasio Escazú"], [3, "06:30", 60, "Gimnasio Escazú"]]);
  addSlots(pablo, [[2, "18:00", 60, "Parque del Este"], [4, "18:00", 60, "Parque del Este"], [6, "08:00", 60, "Parque del Este"]]);
  addSlots(rosa, [[1, "17:00", 45, VIRTUAL], [5, "17:00", 45, VIRTUAL]]);

  // Rutinas: 2–3 por cliente; los días sugeridos salen de sus horarios.
  const ex = (exerciseId: string, sets: number, reps: string, restSec: number | null, note: string | null): RoutineExerciseInput => ({ exerciseId, sets, reps, restSec, note });
  const templates: { name: string; exercises: RoutineExerciseInput[] }[] = [
    {
      name: "Tren inferior",
      exercises: [
        ex("Barbell_Squat", 4, "10", 90, "Baja controlado, espalda recta"),
        ex("Cable_Deadlifts", 3, "12", 60, null),
        ex("Dumbbell_Lunges", 3, "12", 60, null),
        ex("Butt_Lift_Bridge", 3, "15", 45, "Pausa de 1 s arriba"),
        ex("Plank", 3, "45 s", 30, null),
      ],
    },
    {
      name: "Tren superior",
      exercises: [
        ex("Pushups", 4, "10", 60, null),
        ex("One-Arm_Dumbbell_Row", 4, "10", 60, "Codo pegado al cuerpo"),
        ex("Dumbbell_Raise", 3, "12", 45, null),
        ex("Dumbbell_Bicep_Curl", 3, "12", 45, null),
        ex("Bench_Dips", 3, "10", 60, "Si molesta el hombro, flexioná menos"),
      ],
    },
    {
      name: "Cardio y core",
      exercises: [
        ex("Jogging_Treadmill", 1, "20 min", null, "Ritmo en que podás conversar"),
        ex("Fan_Bike", 8, "30 s", 60, "Descanso de 60 s entre series"),
        ex("Air_Bike", 3, "20", 30, null),
        ex("Dead_Bug", 3, "12", 30, null),
        ex("Cat_Stretch", 1, "30 s", null, null),
      ],
    },
  ];
  const routines: Routine[] = [];
  const routineInputs: Record<string, RoutineExerciseInput[]> = {};
  clients.forEach((client, idx) => {
    const days = scheduleSlots.filter((x) => x.clientId === client.id).map((x) => x.weekday);
    const count = idx % 2 === 0 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const t = templates[(i + idx) % templates.length];
      const id = newId("rut");
      routines.push({
        id,
        trainerId: client.trainerId,
        clientId: client.id,
        name: `Día ${"ABC"[i]} — ${t.name}`,
        weekdays: days[i] === undefined ? [] : [days[i]],
        exercises: t.exercises.map((e) => ({
          exerciseId: e.exerciseId,
          name: findExercise(e.exerciseId)?.nameEs ?? e.exerciseId,
          prescription: buildPrescription(e),
          note: e.note,
        })),
      });
      routineInputs[id] = t.exercises.map((e) => ({ ...e }));
    }
  });

  // Medidas: 6 mensuales (la última es hoy) con baja de peso creíble.
  const measurements: Measurement[] = [];
  const start: Record<string, { kg: number; fat: number | null; waist: number | null; kgPerMonth: number }> = {};
  clients.forEach((c, idx) => {
    start[c.id] = {
      kg: 62 + ((idx * 7) % 24) + (idx % 3) * 0.4,
      fat: idx % 4 === 3 ? null : 24 + (idx % 5) * 1.3,
      waist: idx % 5 === 4 ? null : 78 + (idx % 6) * 2.5,
      kgPerMonth: 0.5 + ((idx * 3) % 5) * 0.25,
    };
  });
  for (const c of clients) {
    const b = start[c.id];
    for (let i = 0; i < 6; i++) {
      measurements.push({
        id: newId("med"),
        clientId: c.id,
        date: addMonths(today, -(5 - i)),
        weightKg: Math.round((b.kg - b.kgPerMonth * i) * 10) / 10,
        bodyFatPct: b.fat === null ? null : Math.round((b.fat - 0.5 * i) * 10) / 10,
        waistCm: b.waist === null ? null : Math.round((b.waist - 1.2 * i) * 10) / 10,
      });
    }
  }

  const clientSettings: ClientSettings[] = clients.map(defaultSettingsFor);

  return {
    trainers,
    plans,
    clients,
    payments,
    reminders: [],
    periods: {},
    processedEvents: new Set(),
    checkoutSessions: new Map(),
    clockOffsetDays: 0,
    scheduleSlots,
    routines,
    routineInputs,
    measurements,
    clientSettings,
    exerciseVideos: {},
  };
}
