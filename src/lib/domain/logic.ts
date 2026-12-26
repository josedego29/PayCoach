// Lógica de dominio pura (v7, Flexivo): sin store, sin I/O. Todo recibe "hoy"/"ahora" por parámetro.

import {
  DUE_SOON_DAYS,
  type Attendance,
  type ClientPackage,
  type ClientStatus,
  type Colones,
  type HHMM,
  type ISODate,
  type ISODateTime,
  type MessageKind,
  type Mood,
  type PackageProgress,
  type Payment,
  type PaymentFees,
  type Session,
  type SessionTiming,
  type Weekday,
} from "@/lib/domain/types";
import { MOCK_GATEWAY_FEE_RATE, PLATFORM_FEE_RATE } from "@/lib/payments/types";

export const CR_TIMEZONE = "America/Costa_Rica";
/** Costa Rica es UTC−6 todo el año (sin horario de verano). */
const CR_OFFSET = "-06:00";

// ---------- Fechas y horas ----------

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

const crDayMonthFormat = new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "long", timeZone: "UTC" });

/** "2027-01-01" → "1 de enero". */
export function formatDayMonth(date: ISODate): string {
  return crDayMonthFormat.format(new Date(`${date}T00:00:00Z`));
}

/** Suma meses respetando fin de mes: 31 ene + 1 mes = 28/29 feb. */
export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = parts(date);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const dim = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return toISO(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, dim)));
}

/** Días entre a y b (a − b). Positivo si a es posterior a b. */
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

/** Mes anterior a YYYY-MM. */
export function previousMonth(month: string): string {
  return addMonths(`${month}-01`, -1).slice(0, 7);
}

/** Día de la semana (0 = domingo) de una fecha de calendario. */
export function weekdayOf(date: ISODate): Weekday {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday;
}

export function isValidTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** "HH:MM" → minutos desde medianoche. */
export function timeToMinutes(time: HHMM): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(total: number): HHMM {
  const t = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Hora de fin "HH:MM" de una sesión que empieza en `start` y dura `durationMin`. */
export function sessionEnd(start: HHMM, durationMin: number): HHMM {
  return minutesToTime(timeToMinutes(start) + durationMin);
}

/** Instante de una fecha y hora de Costa Rica. */
export function crInstant(date: ISODate, time: HHMM): Date {
  return new Date(`${date}T${time}:00${CR_OFFSET}`);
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

/** "17:30" → "5:30 p. m." */
export function formatTime12(time: HHMM): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "p. m." : "a. m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
export const weekdayShort = (w: Weekday): string => WEEKDAY_SHORT[w];
export const weekdayLong = (w: Weekday): string => WEEKDAY_LONG[w];

/** ["Lun", "Jue"] → "Lun y Jue"; 3 → "Lun, Mar y Jue". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/** Primer nombre de un nombre completo. */
export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? full;
}

// ---------- Sesiones: horarios y estados ----------

/** Instante de inicio y de fin de una sesión. */
export function sessionWindow(s: Pick<Session, "date" | "start" | "durationMin">): { start: Date; end: Date } {
  const start = crInstant(s.date, s.start);
  return { start, end: new Date(start.getTime() + s.durationMin * 60_000) };
}

/** true si la sesión ya empezó a `now`. */
export function hasStarted(s: Pick<Session, "date" | "start" | "durationMin">, now: Date): boolean {
  return sessionWindow(s).start.getTime() <= now.getTime();
}

/** true si dos sesiones el mismo día se pisan en el tiempo. */
export function overlaps(a: { start: HHMM; durationMin: number }, b: { start: HHMM; durationMin: number }): boolean {
  const as = timeToMinutes(a.start);
  const bs = timeToMinutes(b.start);
  return as < bs + b.durationMin && bs < as + a.durationMin;
}

/**
 * Momento de cada sesión respecto a `now`: past = ya terminó; now = en curso;
 * next = la primera por empezar; later = el resto. Devuelve un mapa id → timing.
 */
export function timingsFor(
  sessions: Pick<Session, "id" | "date" | "start" | "durationMin">[],
  now: Date,
): Map<string, SessionTiming> {
  const out = new Map<string, SessionTiming>();
  const upcoming: { id: string; startMs: number }[] = [];
  for (const s of sessions) {
    const w = sessionWindow(s);
    if (w.end.getTime() <= now.getTime()) out.set(s.id, "past");
    else if (w.start.getTime() <= now.getTime()) out.set(s.id, "now");
    else upcoming.push({ id: s.id, startMs: w.start.getTime() });
  }
  upcoming.sort((a, b) => a.startMs - b.startMs);
  upcoming.forEach((u, i) => out.set(u.id, i === 0 ? "next" : "later"));
  return out;
}

// ---------- Paquetes: progreso, estado y cobertura ----------

/** Total de sesiones del paquete (con extras). */
export const packageTotal = (pkg: Pick<ClientPackage, "sessions" | "extraSessions">): number => pkg.sessions + pkg.extraSessions;

/** Progreso del paquete a partir de sus sesiones. */
export function computeProgress(
  pkg: Pick<ClientPackage, "sessions" | "extraSessions">,
  sessions: Pick<Session, "attendance" | "deducted">[],
): PackageProgress {
  const total = packageTotal(pkg);
  const attended = sessions.filter((s) => s.attendance === "asistio").length;
  const missedDeducted = sessions.filter((s) => s.attendance === "no_asistio" && s.deducted).length;
  const used = attended + missedDeducted;
  const remaining = Math.max(0, total - used);
  const booked = sessions.filter((s) => s.attendance === "sin_marcar").length;
  return { total, attended, used, remaining, booked, toBook: Math.max(0, remaining - booked), streak: attended };
}

/** Vigencia de un paquete: último día válido = inicio + semanas × 7 − 1. */
export function expiryFor(startDate: ISODate, weeks: number): ISODate {
  return addDays(startDate, weeks * 7 - 1);
}

export interface StatusInput {
  pkg: Pick<ClientPackage, "expiresOn"> | null;
  progress: Pick<PackageProgress, "remaining"> | null;
  /** Hay un SINPE reportado y sin confirmar. */
  awaitingSinpe: boolean;
  today: ISODate;
}

/** Estado del cliente y el texto corto de la fila. */
export function evaluateStatus(input: StatusInput): { status: ClientStatus; detail: string } {
  const { pkg, progress, awaitingSinpe, today } = input;
  if (awaitingSinpe) return { status: "pendiente", detail: "SINPE por confirmar" };
  if (!pkg || !progress) return { status: "vencido", detail: "Sin paquete" };
  if (pkg.expiresOn < today) {
    const days = diffDays(today, pkg.expiresOn);
    return { status: "vencido", detail: `Vencido hace ${days} ${days === 1 ? "día" : "días"}` };
  }
  if (progress.remaining <= 0) return { status: "vencido", detail: "Terminó su paquete" };
  const daysLeft = diffDays(pkg.expiresOn, today);
  if (daysLeft <= DUE_SOON_DAYS) {
    const detail = daysLeft === 0 ? "Vence hoy" : daysLeft === 1 ? "Vence mañana" : `Vence en ${daysLeft} días`;
    return { status: "pendiente", detail };
  }
  if (progress.remaining <= 1) return { status: "pendiente", detail: "Le queda 1 sesión" };
  return { status: "al_dia", detail: "Al día" };
}

/** Orden del listado de clientes: al día, pendientes, vencidos. */
export const STATUS_ORDER: Record<ClientStatus, number> = { al_dia: 0, pendiente: 1, vencido: 2 };

/** Si una falta descuenta sesión, según el ajuste del cliente o, si no tiene, el del coach. */
export function deductsOnNoShow(clientSetting: boolean | null, coachDefault: boolean): boolean {
  return clientSetting ?? coachDefault;
}

/** Valor de `deducted` para una marca de asistencia. */
export function deductedFor(attendance: Attendance, deducts: boolean): boolean {
  return attendance === "no_asistio" && deducts;
}

// ---------- Mensajes: hitos y razones ----------

export type SuggestionContext = "half" | "complete" | "multiple" | "ayer" | "otro";

export interface MilestoneInfo {
  kind: MessageKind;
  reason: string;
  context: SuggestionContext;
}

/**
 * Hito de felicitación para `attended` de `total` sesiones, o null.
 * Completar > mitad > múltiplo de 3.
 */
export function milestoneFor(attended: number, total: number): MilestoneInfo | null {
  if (attended <= 0 || total <= 0) return null;
  const reason = `Completó ${attended} de ${total} sesiones`;
  if (attended >= total) return { kind: "felicitacion", reason, context: "complete" };
  if (attended === Math.ceil(total / 2)) return { kind: "felicitacion", reason, context: "half" };
  if (attended % 3 === 0) return { kind: "felicitacion", reason, context: "multiple" };
  return null;
}

/** Razón del recordatorio por falta: "Faltó a su sesión de ayer" / "Faltó el sábado". null si fue hace más de 2 días. */
export function missedReason(sessionDate: ISODate, today: ISODate): { reason: string; context: SuggestionContext } | null {
  const ago = diffDays(today, sessionDate);
  if (ago < 0 || ago > 2) return null;
  if (ago === 0) return { reason: "Faltó a su sesión de hoy", context: "otro" };
  if (ago === 1) return { reason: "Faltó a su sesión de ayer", context: "ayer" };
  return { reason: `Faltó el ${weekdayLong(weekdayOf(sessionDate))}`, context: "otro" };
}

// ---------- v7: agenda del coach, ánimo de la mascota y próximo pago ----------

/** Horario en que el coach puede poner sesiones (minutos desde medianoche) y paso entre inicios. */
export const AGENDA_FIRST_START = 5 * 60;
export const AGENDA_LAST_START = 21 * 60;
export const AGENDA_STEP_MIN = 15;

/** true si es una fecha de calendario real en formato YYYY-MM-DD. */
export function isValidDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && addDays(date, 0) === date;
}

/** Días sin sesiones marcadas a partir de los cuales la mascota vuelve a estar tranquila. */
export const MOOD_STALE_DAYS = 7;

const MOOD_MESSAGES: Record<Mood["kind"], string[]> = {
  celebrando: [
    "¡Qué logro! Estoy muy orgulloso de vos.",
    "¡Lo estás logrando! Celebralo, te lo ganaste.",
    "¡Meta alcanzada! Vamos por la siguiente.",
  ],
  feliz: [
    "¡Qué buena sesión! Seguí así.",
    "Cada sesión suma. ¡Me encanta tu constancia!",
    "¡Muy bien! Nos vemos en la próxima.",
  ],
  triste: [
    "Una falta no borra tu avance. ¡Agendá la próxima y seguimos!",
    "Te extrañé. ¿Retomamos esta semana?",
    "No pasa nada. Lo importante es que volvás.",
  ],
  tranquilo: [
    "Cuando querás, agendá tu próxima sesión.",
    "Tu próximo avance empieza con una sesión. ¡Animate!",
    "Aquí estoy cuando querás retomar.",
  ],
};

/**
 * Ánimo de la mascota a partir de las sesiones del paquete actual. El mensaje cambia según el
 * día, pero es el mismo durante todo el día.
 */
export function moodFor(
  sessions: Pick<Session, "date" | "start" | "attendance">[],
  total: number,
  today: ISODate,
): Mood {
  const marked = sessions
    .filter((s) => s.attendance !== "sin_marcar")
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const last = marked[marked.length - 1];
  let kind: Mood["kind"];
  if (!last || diffDays(today, last.date) > MOOD_STALE_DAYS) kind = "tranquilo";
  else if (last.attendance === "no_asistio") kind = "triste";
  else kind = milestoneFor(marked.filter((s) => s.attendance === "asistio").length, total) ? "celebrando" : "feliz";
  const options = MOOD_MESSAGES[kind];
  const day = Math.abs(diffDays(today, "2000-01-01"));
  return { kind, message: options[day % options.length] };
}

/** Próxima fecha de pago: vencimiento del paquete; hoy si ya está vencido; null sin paquete. */
export function nextPaymentDateFor(
  pkg: Pick<ClientPackage, "expiresOn"> | null,
  status: ClientStatus,
  today: ISODate,
): ISODate | null {
  if (!pkg) return null;
  return status === "vencido" || pkg.expiresOn < today ? today : pkg.expiresOn;
}

// ---------- WhatsApp, SINPE y teléfonos ----------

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

/** "88887777" o "8888-7777" → "8888-7777". null si no son 8 dígitos. */
export function normalizeSinpePhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, "");
  if (!/^\d{8}$/.test(digits)) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

/** "+50688887777" → "8888-7777". */
export function sinpePhoneFromWhatsapp(whatsapp: string): string {
  const digits = whatsapp.replace(/\D/g, "").slice(-8);
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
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

/** % contra el mes anterior, redondeado a entero. null si el anterior fue 0. */
export function changePct(current: Colones, previous: Colones): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

// ---------- CSV ----------

export const CSV_HEADER = [
  "Fecha",
  "Cliente",
  "Tipo",
  "Monto (CRC)",
  "Método",
  "Referencia",
  "Comisión pasarela (CRC)",
  "Comisión plataforma (CRC)",
  "Neto (CRC)",
];

const CSV_METHOD_LABEL = { card: "Tarjeta", sinpe: "SINPE Móvil" } as const;
const CSV_KIND_LABEL = { paquete: "Paquete", sesion_extra: "Sesión extra" } as const;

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
        CSV_KIND_LABEL[payment.kind],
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
