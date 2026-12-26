"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { longDay, time12 } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { IconChevron } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { Sheet } from "@/components/Sheet";
import type { ISODate } from "@/lib/domain/types";
import { blockDays, sessionsOnDays, today } from "@/lib/services";

const REASONS = ["Feriado", "Vacaciones"];

/** "Bloqueado · Feriado" (o solo "Bloqueado"). */
export function blockedLabel(reason: string | null, separator: string): string {
  return reason ? `Bloqueado${separator}${reason}` : "Bloqueado";
}

/** Hoja para bloquear uno o varios días. `onGoTo` abre el día de una sesión que hay que mover. */
export function BlockDaysSheet({
  trainerId,
  initialDate,
  onClose,
  onGoTo,
}: {
  trainerId: string;
  initialDate: ISODate;
  onClose: () => void;
  onGoTo: (date: ISODate) => void;
}) {
  const [from, setFrom] = useState<ISODate>(initialDate);
  const [to, setTo] = useState<ISODate>(initialDate);
  const [reason, setReason] = useState("");
  const all = from && to && from <= to ? sessionsOnDays(trainerId, from, to) : [];
  // Las del horario fijo se quitan solas al bloquear; solo hay que atender las demás.
  const sessions = all.filter((e) => !e.recurring);
  const automatic = all.length - sessions.length;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (tryAction(() => blockDays(trainerId, from, to, reason.trim() || null), from === to ? "Día bloqueado" : "Días bloqueados")) onClose();
  }

  return (
    <Sheet title="Bloquear días" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-[13px] text-muted">Tus clientes no van a ver espacios esos días. Para un solo día, dejá la misma fecha.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde">
            {(id) => (
              <input
                id={id}
                type="date"
                required
                min={today()}
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (to < e.target.value) setTo(e.target.value);
                }}
                className={`${inputClass} px-3`}
              />
            )}
          </Field>
          <Field label="Hasta">
            {(id) => <input id={id} type="date" required min={from || today()} value={to} onChange={(e) => setTo(e.target.value)} className={`${inputClass} px-3`} />}
          </Field>
        </div>
        <Field label="Motivo (opcional)">
          {(id) => <input id={id} maxLength={40} value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} />}
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {REASONS.map((r) => (
            <FilterChip key={r} label={r} selected={reason === r} onClick={() => setReason(reason === r ? "" : r)} />
          ))}
        </div>
        {sessions.length > 0 && (
          <div className="rounded-2xl bg-warn/12 px-3.5 pb-1 pt-3">
            <p role="status" className="text-sm font-semibold text-warn-deep">
              {sessions.length === 1
                ? "Tenés 1 sesión esos días; movela o cancelala."
                : `Tenés ${sessions.length} sesiones esos días; movelas o cancelalas.`}
            </p>
            <ul className="mt-1">
              {sessions.map((e) => (
                <li key={e.session.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onGoTo(e.session.date);
                      onClose();
                    }}
                    className="flex min-h-11 w-full items-center gap-2 py-1 text-left text-sm"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold underline underline-offset-2">{e.clientName}</span>
                      <span className="block text-[13px] text-muted">
                        {longDay(e.session.date)} · {time12(e.session.start)}
                      </span>
                    </span>
                    <IconChevron className="h-4 w-4 shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {automatic > 0 && (
          <p role="status" className="text-sm text-muted">
            {automatic === 1
              ? "1 sesión de horario fijo de esos días se quita sola y no se descuenta."
              : `${automatic} sesiones de horario fijo de esos días se quitan solas y no se descuentan.`}
          </p>
        )}
        <Button type="submit" full className="mt-1">
          {from === to ? "Bloquear día" : "Bloquear días"}
        </Button>
      </form>
    </Sheet>
  );
}
