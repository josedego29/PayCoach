import type { Colones, ISODate } from "@/lib/domain/types";

const crc = new Intl.NumberFormat("es-CR", {
  style: "currency",
  currency: "CRC",
  maximumFractionDigits: 0,
});

/** ₡35 000 */
export function formatCRC(amount: Colones): string {
  return crc.format(amount);
}

/** "2026-12-21" → "21/12/2026" */
export function formatDate(date: ISODate): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

/** Fecha y hora ISO (UTC) → fecha de calendario en Costa Rica, "21/12/2026". */
export function formatDateTimeCR(iso: string): string {
  return new Intl.DateTimeFormat("es-CR", {
    timeZone: "America/Costa_Rica",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

/** "2026-12" → "diciembre 2026" */
export function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CR", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1)),
  );
}

export const STATUS_LABEL = {
  al_dia: "Al día",
  por_vencer: "Por vencer",
  vencido: "Vencido",
} as const;

export const METHOD_LABEL = {
  card: "Tarjeta",
  sinpe_gateway: "SINPE (automático)",
  sinpe_manual: "SINPE (manual)",
} as const;

/** Costo de Meta por mensaje de utilidad a números de Costa Rica (desde oct 2026). */
export const WHATSAPP_COST_USD = 0.0113;

/** Subruta donde se publica el sitio estático ("" o p. ej. "/PayCoach"). */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Ruta del enlace del cliente SIN basePath (para <Link>, que agrega basePath solo). */
export function clientLinkHref(accessToken: string): string {
  return `/c/?token=${encodeURIComponent(accessToken)}`;
}

/** URL absoluta del enlace del cliente para copiar o mandar por WhatsApp. Solo en el navegador. */
export function clientLinkUrl(accessToken: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}${BASE_PATH}${clientLinkHref(accessToken)}`;
}
