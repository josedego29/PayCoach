import type { ClientStatus } from "@/lib/domain/types";
import { IconCheck } from "./icons";

export type PillKind = "al_dia" | "pendiente" | "vencido" | "sinpe" | "pagado";

const LABEL: Record<PillKind, string> = {
  al_dia: "Al día",
  pendiente: "Pendiente",
  vencido: "Vencido",
  sinpe: "SINPE por confirmar",
  pagado: "Pagado",
};

const STYLE: Record<PillKind, string> = {
  al_dia: "bg-accent/12 text-accent-deep",
  pendiente: "bg-warn/12 text-warn-deep",
  vencido: "bg-neg/12 text-neg-deep",
  sinpe: "bg-warn/12 text-warn-deep",
  pagado: "bg-accent/12 text-accent-deep font-bold",
};

/** Tipo de pastilla de un cliente: "sinpe" si tiene un SINPE por confirmar, si no su estado. */
export function pillKindFor(status: ClientStatus, hasSinpePending: boolean): PillKind {
  return hasSinpePending ? "sinpe" : status;
}

/**
 * Pastilla de estado (24 px). Props: kind (al_dia | pendiente | vencido | sinpe | pagado),
 * label (texto propio opcional, por defecto el del tipo). "pagado" lleva una marca de verificación.
 */
export function StatusPill({ kind, label }: { kind: PillKind; label?: string }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold ${STYLE[kind]}`}
    >
      {kind === "pagado" && <IconCheck className="h-3.5 w-3.5" />}
      {label ?? LABEL[kind]}
    </span>
  );
}
