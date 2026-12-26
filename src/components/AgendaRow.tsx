"use client";

import { useState } from "react";
import type { AgendaEntry, Attendance } from "@/lib/domain/types";
import { markAttendance } from "@/lib/services";
import { Button } from "./Button";
import { durationLabel, sessionInstant, time12Parts } from "./dates";
import { IconCheck, IconClose } from "./icons";
import { tryAction } from "./run-action";
import { FixedTag } from "./FixedTag";

function untilLabel(entry: AgendaEntry, nowMs: number): string {
  const min = Math.ceil((sessionInstant(entry.session.date, entry.session.start).getTime() - nowMs) / 60000);
  return min > 0 ? `Siguiente · empieza en ${durationLabel(min)}` : "Siguiente";
}

const STATUS: Record<Attendance, { text: string; color: string }> = {
  asistio: { text: "Asistió", color: "text-accent-ink" },
  no_asistio: { text: "No asistió", color: "text-neg" },
  sin_marcar: { text: "Sin marcar", color: "text-muted" },
};

/**
 * Fila de la agenda del coach (línea de tiempo) con la asistencia. Props: entry, trainerId,
 * nowMs, last. `onMove` y `onCancel` (agenda completa): muestran el estado en texto y, si la
 * sesión está sin marcar, los botones Mover y Cancelar.
 */
export function AgendaRow({
  entry,
  trainerId,
  nowMs,
  last,
  onMove,
  onCancel,
}: {
  entry: AgendaEntry;
  trainerId: string;
  nowMs: number;
  last: boolean;
  onMove?: () => void;
  onCancel?: () => void;
}) {
  const { session, timing } = entry;
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const t = time12Parts(session.start);
  const marked = session.attendance !== "sin_marcar";
  const showButtons = entry.needsAttendance || (marked && editing);
  const full = Boolean(onMove || onCancel);

  let tag: React.ReactNode = null;
  let nextLine: string | null = null;
  if (entry.needsAttendance) {
    tag = <span className="shrink-0 text-xs font-bold text-warn">{timing === "now" ? "Ahora · sin marcar" : "Sin marcar"}</span>;
  } else if (timing === "next") {
    nextLine = untilLabel(entry, nowMs);
  }

  // Ya pasó y está marcada: una sola línea (se expande al tocar).
  const compactable = marked && timing === "past";

  function mark(a: Attendance) {
    if (tryAction(() => markAttendance(trainerId, session.id, a))) setEditing(false);
  }

  if (compactable && !expanded) {
    return (
      <li>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          aria-label={`${t.time} ${t.ap}, ${entry.clientName}, ${STATUS[session.attendance].text}. Tocá para ver más`}
          className="my-0.5 flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-muted hover:bg-surface"
        >
          <span className="w-[74px] shrink-0 font-display font-semibold">
            {t.time} <span className="text-[11px] font-normal">{t.ap}</span>
          </span>
          <span className="min-w-0 flex-1 truncate font-semibold text-ink">{entry.clientName}</span>
          {entry.recurring && <FixedTag />}
          <span className={STATUS[session.attendance].color}>
            {session.attendance === "asistio" ? <IconCheck className="h-5 w-5" /> : <IconClose className="h-5 w-5" />}
          </span>
        </button>
      </li>
    );
  }

  return (
    <li className="flex items-stretch">
      <div className="w-[60px] flex-none pt-[15px] pr-1 text-right">
        <p className="font-display text-[15px] font-semibold leading-5">{t.time}</p>
        <p className="text-xs leading-4 text-muted">{t.ap}</p>
      </div>
      <div className="relative w-6 flex-none" aria-hidden="true">
        <div className={`absolute left-[11px] w-0.5 bg-line ${last ? "top-0 h-6" : "inset-y-0"}`} />
        <div
          className={`absolute left-[5px] top-6 h-3.5 w-3.5 rounded-full border-2 ${
            timing === "now" || timing === "next" ? "border-accent bg-accent" : "border-line2 bg-line2"
          }`}
        />
      </div>
      <div className="my-1.5 min-w-0 flex-1 rounded-2xl border border-line/70 bg-surface p-3.5 shadow-card">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-base font-semibold">
              <span className="truncate">{entry.clientName}</span>
              {entry.recurring && <FixedTag />}
            </p>
            <p className="text-[13px] leading-[18px] text-muted">
              {session.focus} · {session.durationMin} min
            </p>
            {!full && nextLine && !marked && <p className="text-xs font-bold text-accent-ink">{nextLine}</p>}
            {full && <p className={`text-[13px] font-semibold ${STATUS[session.attendance].color}`}>{STATUS[session.attendance].text}</p>}
          </div>
          {marked && !showButtons ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`${STATUS[session.attendance].text}. Tocá para corregir`}
              className={`-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${STATUS[session.attendance].color}`}
            >
              {session.attendance === "asistio" ? <IconCheck className="h-5 w-5" /> : <IconClose className="h-5 w-5" />}
            </button>
          ) : (
            !full && tag
          )}
        </div>
        {showButtons && (
          <>
            <div className="mt-2.5 flex gap-2">
              <Button size="sm" className="flex-1 !px-2" onClick={() => mark("asistio")}>
                <IconCheck className="h-4 w-4" /> Asistió
              </Button>
              <Button size="sm" variant="danger" className="flex-1 !px-2" onClick={() => mark("no_asistio")}>
                <IconClose className="h-4 w-4" /> No asistió
              </Button>
            </div>
            {marked && (
              <div className="mt-1 flex justify-between">
                <button type="button" onClick={() => mark("sin_marcar")} className="h-11 text-[13px] font-semibold text-muted">
                  Deshacer marca
                </button>
                <button type="button" onClick={() => setEditing(false)} className="h-11 text-[13px] font-semibold text-muted">
                  Cancelar
                </button>
              </div>
            )}
          </>
        )}
        {compactable && !editing && (
          <button type="button" onClick={() => setExpanded(false)} aria-expanded={true} className="-mb-2 h-11 text-[13px] font-semibold text-muted">
            Compactar
          </button>
        )}
        {full && !marked && (
          <div className="mt-2.5 flex gap-2">
            <Button size="sm" variant="outline" className="flex-1 !px-2" onClick={onMove} aria-label={`Mover la sesión de ${entry.clientName}`}>
              Mover
            </Button>
            <Button size="sm" variant="outline" className="flex-1 !px-2" onClick={onCancel} aria-label={`Cancelar la sesión de ${entry.clientName}`}>
              Cancelar
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
