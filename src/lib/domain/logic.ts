// Lógica de dominio pura: sin store, sin I/O. Todo recibe "hoy" por parámetro.

import {
  DUE_SOON_DAYS,
  type Client,
  type ClientStatus,
  type Colones,
  type ISODate,
  type ISODateTime,
  type Payment,
  type PaymentFees,
  type Plan,
  type ReminderKind,
  type ScheduleSlot,
  type Weekday,
} from "@/lib/domain/types";
import { MOCK_GATEWAY_FEE_RATE, PLATFORM_FEE_RATE } from "@/lib/payments/types";

export const CR_TIMEZONE = "America/Costa_Rica";
export const MAX_AUTOMATIC_REMINDERS_PER_PERIOD = 3;
export const OVERDUE_REMINDER_DAYS = [1, 3, 7] as const;

// ---------- Fechas ----------

const crDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: CR_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Fecha de calendario (YYYY-MM-DD) en Costa Rica para un instante dado. */
export function crDate(instant: Date | ISODateTime): ISODate {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  return crDateFormat.format(d);
}

function parts(date: ISODate): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

function toISO(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: ISODate, days: number): ISODate {
  const [y, m, d] = parts(date);
  return toISO(Date.UTC(y, m - 1, d + days));
}

/** Suma un mes respetando fin de mes: 31 ene + 1 mes = 28/29 feb. */
export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = parts(date);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const dim = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return toISO(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, dim)));
}

/** Días entre a y b (a - b). Positivo si a es posterior a b. */
export function diffDays(a: ISODate, b: ISODate): number {
  const [ay, am, ad] = parts(a);
  const [by, bm, bd] = parts(b);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
}

export function monthOf(date: ISODate): string {
  return date.slice(0, 7);
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

// ---------- Estado del cliente ----------

export function clientStatus(
  client: Pick<Client, "paidThrough" | "sessionsRemaining">,
  plan: Pick<Plan, "kind">,
  today: ISODate,
): ClientStatus {
  if (plan.kind === "sessions") {
    const left = client.sessionsRemaining ?? 0;
    if (left <= 0) return "vencido";
    if (left === 1) return "por_vencer";
    return "al_dia";
  }
  if (client.paidThrough === null || client.paidThrough < today) return "vencido";
  return diffDays(client.paidThrough, today) <= DUE_SOON_DAYS ? "por_vencer" : "al_dia";
}

/**
 * Días de atraso (>0) o días que faltan (<=0). null en planes de sesiones.
 * Si nunca pagó se cuenta desde el día de alta (mínimo 1).
 */
export function daysOverdue(
  client: Pick<Client, "paidThrough" | "createdAt">,
  plan: Pick<Plan, "kind">,
  today: ISODate,
): number | null {
  if (plan.kind === "sessions") return null;
  if (client.paidThrough === null) return Math.max(1, diffDays(today, crDate(client.createdAt)));
  return diffDays(today, client.paidThrough);
}

// ---------- Cobertura al confirmar un pago ----------

/** Devuelve los campos de cobertura actualizados tras confirmar un pago. */
export function extendCoverage(
  client: Pick<Client, "paidThrough" | "sessionsRemaining">,
  plan: Pick<Plan, "kind" | "sessionCount">,
  today: ISODate,
): { paidThrough: ISODate | null; sessionsRemaining: number | null } {
  if (plan.kind === "sessions") {
    return {
      paidThrough: client.paidThrough,
      sessionsRemaining: (client.sessionsRemaining ?? 0) + (plan.sessionCount ?? 0),
    };
  }
  const yesterday = addDays(today, -1);
  const base = client.paidThrough && client.paidThrough > yesterday ? client.paidThrough : yesterday;
  return { paidThrough: addMonths(base, 1), sessionsRemaining: client.sessionsRemaining };
}

// ---------- Recordatorios ----------

export interface ReminderHistoryItem {
  kind: ReminderKind;
  sentOn: ISODate;
  automatic: boolean;
}

export interface ReminderContext {
  today: ISODate;
  plan: Pick<Plan, "kind">;
  client: Pick<Client, "paidThrough" | "sessionsRemaining" | "createdAt">;
  /** Recordatorios del periodo de cobro vigente (desde el último pago confirmado). */
  periodReminders: ReminderHistoryItem[];
  /** Recordatorios enviados HOY (de cualquier periodo, manuales o automáticos). */
  sentToday: boolean;
}

/** Qué recordatorio toca hoy según el calendario, sin considerar topes. */
export function scheduledReminderKind(
  ctx: Pick<ReminderContext, "today" | "plan" | "client">,
): ReminderKind | null {
  const { today, plan, client } = ctx;
  if (plan.kind === "sessions") {
    const left = client.sessionsRemaining ?? 0;
    if (left === 1) return "upcoming";
    if (left <= 0) return "overdue";
    return null;
  }
  if (client.paidThrough === null) {
    const since = diffDays(today, crDate(client.createdAt));
    return (OVERDUE_REMINDER_DAYS as readonly number[]).includes(since) ? "overdue" : null;
  }
  const delta = diffDays(client.paidThrough, today);
  if (delta === DUE_SOON_DAYS) return "upcoming";
  if (delta === 0) return "due_today";
  if ((OVERDUE_REMINDER_DAYS as readonly number[]).includes(-delta)) return "overdue";
  return null;
}

/** Recordatorio que el cron debe mandar hoy a este cliente, o null. */
export function automaticReminderFor(ctx: ReminderContext): ReminderKind | null {
  if (ctx.sentToday) return null;
  const automaticCount = ctx.periodReminders.filter((r) => r.automatic).length;
  if (automaticCount >= MAX_AUTOMATIC_REMINDERS_PER_PERIOD) return null;
  const kind = scheduledReminderKind(ctx);
  if (!kind) return null;
  // Planes de sesiones no tienen fecha: un solo aviso de cada tipo por periodo.
  if (ctx.plan.kind === "sessions" && ctx.periodReminders.some((r) => r.kind === kind)) return null;
  return kind;
}

/** Tipo de recordatorio para un envío manual; null si el cliente está al día. */
export function manualReminderKind(
  ctx: Pick<ReminderContext, "today" | "plan" | "client">,
): ReminderKind | null {
  const status = clientStatus(ctx.client, ctx.plan, ctx.today);
  if (status === "al_dia") return null;
  if (ctx.plan.kind === "sessions") return (ctx.client.sessionsRemaining ?? 0) <= 0 ? "overdue" : "upcoming";
  const days = daysOverdue(ctx.client, ctx.plan, ctx.today) ?? 0;
  if (days > 0) return "overdue";
  return days === 0 ? "due_today" : "upcoming";
}

// ---------- WhatsApp y SINPE ----------

/** Normaliza un WhatsApp de Costa Rica a E.164 (+506XXXXXXXX). null si es inválido. */
export function normalizeWhatsapp(input: string): string | null {
  let digits = input.replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 11 && digits.startsWith("506")) digits = digits.slice(3);
  if (digits.length !== 8 || /^[01]/.test(digits)) return null;
  return `+506${digits}`;
}

/** Referencia SINPE: 6 a 30 caracteres alfanuméricos. Devuelve la referencia limpia o null. */
export function normalizeSinpeReference(input: string): string | null {
  const ref = input.trim();
  return /^[A-Za-z0-9]{6,30}$/.test(ref) ? ref : null;
}

// ---------- Comisiones simuladas ----------

export function computeFees(amountCRC: Colones): PaymentFees {
  const gatewayFeeCRC = Math.round(amountCRC * MOCK_GATEWAY_FEE_RATE);
  const platformFeeCRC = Math.round(amountCRC * PLATFORM_FEE_RATE);
  return {
    gatewayFeeCRC,
    platformFeeCRC,
    netToTrainerCRC: amountCRC - gatewayFeeCRC - platformFeeCRC,
  };
}

// ---------- CSV ----------

export const CSV_HEADER = [
  "Fecha",
  "Cliente",
  "Monto (CRC)",
  "Método",
  "Referencia",
  "Comisión pasarela (CRC)",
  "Comisión plataforma (CRC)",
  "Neto (CRC)",
];

const CSV_METHOD_LABEL = {
  card: "Tarjeta",
  sinpe_gateway: "SINPE (automático)",
  sinpe_manual: "SINPE (manual)",
} as const;

/** Escapa un campo CSV (comas, comillas, saltos de línea) y neutraliza fórmulas de Excel. */
export function csvField(value: string | number): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(rows: { payment: Payment; clientName: string }[]): string {
  const lines = [CSV_HEADER.map(csvField).join(",")];
  for (const { payment, clientName } of rows) {
    const fees = payment.fees;
    lines.push(
      [
        crDate(payment.confirmedAt ?? payment.createdAt),
        clientName,
        payment.amountCRC,
        CSV_METHOD_LABEL[payment.method],
        payment.reference,
        fees?.gatewayFeeCRC ?? 0,
        fees?.platformFeeCRC ?? 0,
        fees?.netToTrainerCRC ?? payment.amountCRC,
      ]
        .map(csvField)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

// ---------- v3: agenda, horas y tendencia ----------

/** Día de la semana (0 = domingo) de una fecha de calendario. */
export function weekdayOf(date: ISODate): Weekday {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday;
}

const crTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CR_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Minutos desde medianoche (hora de Costa Rica) de un instante. */
export function crMinutes(instant: Date): number {
  const p = crTimeFormat.formatToParts(instant);
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0);
  const m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** "HH:MM" → minutos desde medianoche. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Hora de fin "HH:MM" de una sesión que empieza en `start` y dura `durationMin`. */
export function sessionEnd(start: string, durationMin: number): string {
  const total = (timeToMinutes(start) + durationMin) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** past: ya terminó; now: en curso (inicio inclusive, fin exclusive); upcoming: aún no empieza. */
export function slotTiming(start: string, durationMin: number, nowMinutes: number): "past" | "now" | "upcoming" {
  const s = timeToMinutes(start);
  if (nowMinutes < s) return "upcoming";
  return nowMinutes < s + durationMin ? "now" : "past";
}

/** Cambio porcentual con 1 decimal. null si el valor previo es 0 (o negativo). */
export function changePct(current: Colones, previous: Colones): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * Rango "día 1 hasta el mismo día" del mes anterior a `today`. Si el mes anterior tiene menos
 * días, el final se acota a su último día.
 */
export function previousMonthRange(today: ISODate): { from: ISODate; to: ISODate } {
  const [y, m, d] = parts(today);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const dim = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0)).getUTCDate();
  const from = toISO(prev.getTime());
  return { from, to: addDays(from, Math.min(d, dim) - 1) };
}

/** Próxima ocurrencia de un horario semanal, desde hoy a `nowMinutes` (solo sesiones que aún no empiezan). */
export function nextSlotOccurrence(
  slots: Pick<ScheduleSlot, "weekday" | "start" | "location">[],
  today: ISODate,
  nowMinutes: number,
): { date: ISODate; start: string; location: string } | null {
  for (let i = 0; i <= 7; i++) {
    const date = addDays(today, i);
    const wd = weekdayOf(date);
    const candidates = slots
      .filter((s) => s.weekday === wd && (i > 0 || timeToMinutes(s.start) > nowMinutes))
      .sort((a, b) => a.start.localeCompare(b.start));
    if (candidates.length) return { date, start: candidates[0].start, location: candidates[0].location };
  }
  return null;
}
