"use client";

import { ACCENT_PRESETS } from "@/lib/domain/types";
import { getActiveClientToken, getBrandingForClient } from "@/lib/services";
import { useStore } from "@/components/useDemo";

// Botón "+" en ámbar cálido (spec v7): Fab lee --fab-bg y --fab-ink.
const FAB_CSS = `[data-theme="cliente"]{--fab-bg:linear-gradient(135deg,#F6C766,#FFB37A);--fab-ink:#3A2600}`;

/** El fondo con tinte más oscuro donde va texto de acento (surface2 del tema claro). */
const TINT: Rgb = [231, 241, 242];

type Rgb = [number, number, number];

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Oscurece el color hasta que se lea como texto (contraste AA 4,5:1) sobre los fondos claros. */
function readableInk(hex: string): string {
  let rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
  while ((luminance(TINT) + 0.05) / (luminance(rgb) + 0.05) < 4.5) {
    rgb = rgb.map((c) => Math.floor(c * 0.95)) as Rgb;
  }
  return `rgb(${rgb.join(",")})`;
}

/** Color de acento del coach sobre el tema del cliente: el original en fondos, oscurecido en texto. */
export function ClientTheme() {
  const { mounted } = useStore();
  const branding = mounted ? getBrandingForClient(getActiveClientToken()) : null;
  // Turquesa es la paleta del tema: no hace falta sobrescribir nada.
  const hex = branding && branding.accent !== "turquesa" ? ACCENT_PRESETS[branding.accent]?.hex : undefined;
  const ink = hex ? readableInk(hex) : "";
  const accent = hex
    ? `div[data-theme="cliente"]{--accent:${hex};--accent-ink:${ink};--chart:${ink}}div[data-theme="cliente"] :focus-visible{outline-color:${ink}}`
    : "";
  return <style>{FAB_CSS + accent}</style>;
}
