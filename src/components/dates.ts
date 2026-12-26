import type { HHMM, ISODate, Weekday } from "@/lib/domain/types";

/** Lun…Dom en el orden de la semana (Weekday: 0 = domingo). */
export const WEEK_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_SHORT: Record<Weekday, string> = { 0: "Dom", 1: "Lun", 2: "Mar", 3: "Mié", 4: "Jue", 5: "Vie", 6: "Sáb" };
export const WEEKDAY_LONG: Record<Weekday, string> = {
  0: "Domingo",
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
};

/** [1] → "Lunes"; [1,4] → "Lun y Jue"; [] → "Sin días". */
export function weekdaysLabel(days: Weekday[]): string {
  const sorted = WEEK_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 0) return "Sin días";
  if (sorted.length === 1) return WEEKDAY_LONG[sorted[0]];
  const names = sorted.map((d) => WEEKDAY_SHORT[d]);
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** "Lunes · 6:00 a. m." */
export function recurringLabel(weekday: Weekday, start: HHMM): string {
  return `${WEEKDAY_LONG[weekday]} · ${time12(start)}`;
}

/** Junta los días que comparten hora: "Lun y Jue · 6:00 a. m." (varias horas, separadas por "; "). */
export function recurringSummary(slots: { weekday: Weekday; start: HHMM }[]): string {
  const byTime = new Map<HHMM, Weekday[]>();
  for (const s of slots) byTime.set(s.start, [...(byTime.get(s.start) ?? []), s.weekday]);
  return [...byTime]
    .map(([start, days]) => {
      const names = WEEK_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAY_SHORT[d]);
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0];
      return `${list} · ${time12(start)}`;
    })
    .join("; ");
}

/** "06:00" → { time: "6:00", ap: "a. m." } */
export function time12Parts(hhmm: HHMM): { time: string; ap: string } {
  const [h, m] = hhmm.split(":").map(Number);
  return { time: `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`, ap: h < 12 ? "a. m." : "p. m." };
}

/** "17:30" → "5:30 p. m." */
export function time12(hhmm: HHMM): string {
  const { time, ap } = time12Parts(hhmm);
  return `${time} ${ap}`;
}

/** Instante de una sesión (hora de Costa Rica, UTC−6 todo el año). */
export function sessionInstant(date: ISODate, start: HHMM): Date {
  return new Date(`${date}T${start}:00-06:00`);
}

/** 80 → "1 h 20 min"; 35 → "35 min"; 120 → "2 h". */
export function durationLabel(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

const dayFmt = new Intl.DateTimeFormat("es-CR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "2026-12-21" → "Lunes 21 de diciembre" */
export function longDay(date: ISODate): string {
  const [y, m, d] = date.split("-").map(Number);
  const parts = dayFmt.formatToParts(new Date(Date.UTC(y, m - 1, d)));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wd = get("weekday");
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${get("day")} de ${get("month")}`;
}

/** "2026-12" → "diciembre" */
export function monthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** "2026-12" → mes anterior "2026-11" */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12" → mes siguiente */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKeyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" });

/** Instante → "HH:MM" en Costa Rica. */
export function clockCR(d: Date): HHMM {
  return clockFmt.format(d).replace(/^24/, "00");
}

/** Instante → "YYYY-MM-DD" en Costa Rica. */
export function dayCR(d: Date): ISODate {
  return dayKeyFmt.format(d);
}

/** Primer nombre: "Valeria Mora" → "Valeria". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Suma días a una fecha de calendario. */
export function addDaysISO(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekdayOfDate(date: ISODate): Weekday {
  return new Date(`${date}T12:00:00Z`).getUTCDay() as Weekday;
}

/** Lunes de la semana de esa fecha. */
export function mondayOf(date: ISODate): ISODate {
  return addDaysISO(date, -((weekdayOfDate(date) + 6) % 7));
}
