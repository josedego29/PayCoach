// Repositorio en memoria. El estado vive en globalThis para sobrevivir recargas del dev server
// y compartirse entre route handlers y server components. Toda lectura de datos de un
// entrenador filtra por trainerId (simula RLS de Supabase).

import { randomUUID } from "node:crypto";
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

const KEY = "__paycoach_store__";
type G = typeof globalThis & { [KEY]?: StoreState };

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

export function db(): StoreState {
  const g = globalThis as G;
  if (!g[KEY]) g[KEY] = buildSeed(new Date());
  return g[KEY];
}

/** Recarga la semilla y el reloj real. */
export function resetStore(): void {
  (globalThis as G)[KEY] = buildSeed(new Date());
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
      accessToken: randomUUID(),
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
