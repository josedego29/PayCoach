"use client";

import { ACCENT_PRESETS } from "@/lib/domain/types";
import { getActiveClientToken, getBrandingForClient } from "@/lib/services";
import { useStore } from "@/components/useDemo";

/** Acento del tema claro (globals.css): el que se ve con la paleta turquesa por defecto. */
const DEFAULT_ACCENT = "#1CC9C6";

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

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Botón "+" siempre con el color del coach: degradado a una versión un poco más clara y sombra para
 * resaltar sobre el blanco. El ícono va blanco u oscuro, el que más contraste en ambos extremos.
 * Fab lee --fab-bg y --fab-ink.
 */
function fabCss(hex: string): string {
  const base = toRgb(hex);
  const light = base.map((c) => Math.round(c + (255 - c) * 0.18)) as Rgb;
  const worst = (ink: string) => Math.min(contrast(toRgb(ink), base), contrast(toRgb(ink), light));
  const ink = worst("#FFFFFF") >= worst("#07151C") ? "#FFFFFF" : "#07151C";
  return `[data-theme="cliente"]{--fab-bg:linear-gradient(135deg,${hex},rgb(${light.join(",")}));--fab-ink:${ink};--fab-shadow:0 6px 16px rgba(7,21,28,0.22),0 2px 4px rgba(7,21,28,0.14)}`;
}

/** Oscurece el color hasta que se lea como texto (contraste AA 4,5:1) sobre los fondos claros. */
function readableInk(hex: string): string {
  let rgb = toRgb(hex);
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
  return <style>{fabCss(hex ?? DEFAULT_ACCENT) + accent}</style>;
}
