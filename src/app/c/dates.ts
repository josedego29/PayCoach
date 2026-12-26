import type { ISODate, ISODateTime, HHMM, RescheduleAllowance } from "@/lib/domain/types";

const dayMonth = new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "long", timeZone: "UTC" });
const weekdayShort = new Intl.DateTimeFormat("es-CR", { weekday: "short", timeZone: "UTC" });
const monthShort = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" });
const crDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Costa_Rica",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const utc = (iso: ISODate) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2026-12-21" → "21 de diciembre" */
export const longDate = (iso: ISODate) => dayMonth.format(utc(iso));

/** Días de `a` a `b` (b − a). */
export const diffDays = (a: ISODate, b: ISODate) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);

/** Suma días a una fecha de calendario. */
export function addDays(iso: ISODate, n: number): ISODate {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-25" → "Vie" */
export const weekdayAbbrOf = (iso: ISODate) => cap(weekdayShort.format(utc(iso)).replace(".", ""));

/** "2026-12-25" → "25" */
export const dayNumber = (iso: ISODate) => String(Number(iso.split("-")[2]));

/** "2026-12-24" → "Jue 24" */
export const shortDay = (iso: ISODate) => `${weekdayAbbrOf(iso)} ${dayNumber(iso)}`;

/** "2026-12-25" → "Vie 25 de diciembre" */
export const fullDay = (iso: ISODate) => `${weekdayAbbrOf(iso)} ${longDate(iso)}`;

/** "2026-07" → "Jul" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return cap(monthShort.format(new Date(Date.UTC(y, m - 1, 1))).replace(".", "").slice(0, 3));
}

/** "07:30" → "7:30 a. m."; "16:00" → "4:00 p. m." */
export function fmtTime(t: HHMM): string {
  const [h, m] = t.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** Fecha de calendario (Costa Rica) de un instante ISO. */
export const crDateOf = (iso: ISODateTime): ISODate => crDay.format(new Date(iso));

/** "Hoy", "Mañana", "Ayer" o "Jue 24". */
export function relDayLabel(date: ISODate, today: ISODate): string {
  const d = diffDays(today, date);
  if (d === 0) return "Hoy";
  if (d === 1) return "Mañana";
  if (d === -1) return "Ayer";
  return shortDay(date);
}

/** Instante de inicio de una sesión (hora de Costa Rica, UTC−6 sin horario de verano). */
export const startMs = (date: ISODate, start: HHMM) => Date.parse(`${date}T${start}:00-06:00`);

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** "2 por semana" o "A tu ritmo". */
export const perWeekLabel = (perWeek: number | null, lower = false) =>
  perWeek === null ? (lower ? "a tu ritmo" : "A tu ritmo") : `${perWeek} por semana`;

/** Valor con coma decimal: 78.9 → "78,9". */
export const decimalEs = (v: number) => String(v).replace(".", ",");

const monthLong = new Intl.DateTimeFormat("es-CR", { month: "long", timeZone: "UTC" });

/** "2026-07" → "julio" */
export function monthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return monthLong.format(new Date(Date.UTC(y, m - 1, 1)));
}

/** "2026-12-17" → "jue 17 dic" */
export function logDay(iso: ISODate): string {
  const month = monthLabel(iso.slice(0, 7)).toLowerCase();
  return `${weekdayAbbrOf(iso).toLowerCase()} ${dayNumber(iso)} ${month}`;
}

/** Por qué no se puede reagendar (null si todavía hay cupo). */
export function rescheduleBlock({ limit, remaining, resetsOn }: RescheduleAllowance, coach: string): string | null {
  if (limit === 0) return "Tu coach no permite reagendar desde la app.";
  if (remaining > 0) return null;
  return `Ya reagendaste ${plural(limit, "sesión", "sesiones")} este mes, el máximo que permite ${coach}. Se renueva el ${resetsOn.endsWith("-01") ? `1 de ${monthName(resetsOn.slice(0, 7))}` : longDate(resetsOn)}.`;
}
