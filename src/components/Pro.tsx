"use client";

import type { ReactNode } from "react";
import type { ProFeature } from "@/lib/domain/types";
import { listProFeatures } from "@/lib/services";
import { Button } from "./Button";
import { IconLock } from "./icons";

/** Dónde se activa PRO (tarjeta de Ajustes del coach). */
export const PRO_HREF = "/t/ajustes/#pro";

/** Etiqueta ámbar "Disponible en Pro" con candado, para lo que Free ve pero no puede usar. */
export function ProBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-warn/20 px-2 py-1 text-xs font-bold text-warn ${className}`}>
      <IconLock className="h-3.5 w-3.5" />
      Disponible en Pro
    </span>
  );
}

/**
 * Bloque para algo bloqueado en Free: etiqueta, el beneficio PRO, `children` (explicación o vista
 * deshabilitada) y el botón "Ver Flexivo PRO". Quien lo usa decide cuándo mostrarlo (!isPro).
 */
export function ProLock({ feature, className = "", children }: { feature: ProFeature; className?: string; children?: ReactNode }) {
  const info = listProFeatures().find((f) => f.key === feature);
  return (
    <div className={`rounded-[20px] border-[1.5px] border-dashed border-warn/60 p-4 ${className}`}>
      <ProBadge />
      {info && <p className="mt-2 text-base font-semibold">{info.title}</p>}
      {children && <div className="mt-1 text-sm leading-5 text-muted">{children}</div>}
      <Button href={PRO_HREF} variant="outline" size="sm" full className="mt-3 !border-warn !text-warn">
        Ver Flexivo PRO
      </Button>
    </div>
  );
}
