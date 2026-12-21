"use client";

import { ACCENT_PRESETS } from "@/lib/domain/types";
import { getActiveClientToken, getBrandingForClient } from "@/lib/services";
import { useStore } from "@/components/useDemo";

// Botón "+" en ámbar cálido (spec v7): Fab lee --fab-bg y --fab-ink.
const FAB_CSS = `[data-theme="cliente"]{--fab-bg:linear-gradient(135deg,#F6C766,#FFB37A);--fab-ink:#3A2600}`;

/** Color de acento del coach (solo con PRO; services ya lo resuelve) sobre el tema del cliente. */
export function ClientTheme() {
  const { mounted } = useStore();
  const branding = mounted ? getBrandingForClient(getActiveClientToken()) : null;
  const hex = branding ? ACCENT_PRESETS[branding.accent]?.hex : undefined;
  const accent = hex ? `div[data-theme="cliente"]{--accent:${hex};--accent-ink:${hex};--chart:${hex}}` : "";
  return <style>{FAB_CSS + accent}</style>;
}
