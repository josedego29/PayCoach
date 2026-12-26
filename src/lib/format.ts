import type { Colones, ISODate } from "@/lib/domain/types";

/** ₡35.000 (punto de miles, como el diseño de Flexivo y el uso común en Costa Rica). */
export function formatCRC(amount: Colones): string {
  const n = Math.round(amount);
  const digits = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}₡${digits}`;
}

/** 19.99 → "$19,99" (punto de miles y coma decimal, como el resto de la app). */
export function formatUSD(amount: number): string {
  const [int, dec] = Math.abs(amount).toFixed(2).split(".");
  return `${amount < 0 ? "-" : ""}$${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${dec}`;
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

/**
 * Extrae el id de un link de YouTube: youtube.com/watch?v=, youtu.be/, youtube.com/shorts/,
 * youtube.com/embed/, youtube-nocookie.com/embed/, m.youtube.com, music.youtube.com no.
 * Devuelve null si no es un link de YouTube válido.
 */
export function parseYouTubeId(input: string): string | null {
  const ID = /^[A-Za-z0-9_-]{11}$/;
  let url: URL;
  try {
    url = new URL(input.trim().startsWith("http") ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(shorts|embed|live)\/([^/]+)/);
      if (m) id = m[2];
    }
  }
  return id && ID.test(id) ? id : null;
}

/** URL del reproductor oficial (modo de privacidad mejorada). */
export function youTubeEmbedUrl(youtubeId: string): string {
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&modestbranding=1&playsinline=1`;
}
