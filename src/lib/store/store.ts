// Repositorio en memoria. El estado vive en globalThis para sobrevivir recargas del dev server
// y compartirse entre route handlers y server components. Toda lectura de datos de un
// entrenador filtra por trainerId (simula RLS de Supabase).

import { addDays, crDate, extendCoverage, computeFees } from "@/lib/domain/logic";
import type {
  Client,
  ISODate,
  ISODateTime,
  Payment,
  Plan,
  Reminder,
  Trainer,
} from "@/lib/domain/types";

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
}

export const STORAGE_KEY = "paycoach-demo-v1";
export const TRAINER_KEY = "paycoach-demo-trainer";
const STORAGE_VERSION = 1;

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
    const arrays = [p.trainers, p.plans, p.clients, p.payments, p.reminders, p.processedEvents, p.checkoutSessions];
    if (!arrays.every(Array.isArray)) return null;
    if (typeof p.periods !== "object" || p.periods === null || Array.isArray(p.periods)) return null;
    if (!Number.isInteger(p.clockOffsetDays)) return null;
    return {
      trainers: p.trainers!,
      plans: p.plans!,
      clients: p.clients!,
      payments: p.payments!,
      reminders: p.reminders!,
      periods: p.periods,
      processedEvents: new Set(p.processedEvents),
      checkoutSessions: new Map(p.checkoutSessions),
      clockOffsetDays: p.clockOffsetDays as number,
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
  };
}
