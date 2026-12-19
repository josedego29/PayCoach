import type { ISODate } from "@/lib/domain/types";

const dayMonth = new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("es-CR", { weekday: "long", timeZone: "UTC" });
const weekdayShort = new Intl.DateTimeFormat("es-CR", { weekday: "short", timeZone: "UTC" });

const utc = (iso: ISODate) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** "2026-12-21" → "21 de diciembre" */
export const longDate = (iso: ISODate) => dayMonth.format(utc(iso));

/** "2026-12-21" → "lunes" */
export const weekdayName = (iso: ISODate) => weekday.format(utc(iso));

/** 0 = domingo … 6 = sábado → "dom", "lun"… */
export const weekdayAbbr = (n: number) => weekdayShort.format(new Date(Date.UTC(2023, 0, 1 + n))).replace(".", "");

/** Días de `a` a `b` (b − a). */
export const diffDays = (a: ISODate, b: ISODate) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
