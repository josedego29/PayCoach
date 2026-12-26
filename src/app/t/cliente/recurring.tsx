"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { recurringLabel, time12, WEEK_ORDER, WEEKDAY_LONG, WEEKDAY_SHORT } from "@/components/dates";
import { FilterChip } from "@/components/FilterChip";
import { IconPlus } from "@/components/icons";
import { RecurringSuggestion } from "@/components/RecurringSuggestion";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SectionHeader } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import type { HHMM, RecurringSlot, Weekday } from "@/lib/domain/types";
import {
  addRecurringSlot,
  getTrainerSettings,
  listClientRecurringSlots,
  listNotifications,
  removeRecurringSlot,
} from "@/lib/services";

/** Sección "Horario fijo" del detalle del cliente. */
export function ClientRecurring({ trainerId, clientId }: { trainerId: string; clientId: string }) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RecurringSlot | null>(null);
  const slots = listClientRecurringSlots(trainerId, clientId);
  const suggestion = listNotifications(trainerId).find((n) => n.kind === "horario_fijo" && n.clientId === clientId);

  return (
    <>
      <SectionHeader
        title="Horario fijo"
        className="mt-6"
        right={
          <Button size="sm" onClick={() => setAdding(true)}>
            <IconPlus className="h-4 w-4" /> Reservar horario
          </Button>
        }
      />
      {suggestion?.kind === "horario_fijo" && (
        <div className="mb-2">
          <RecurringSuggestion trainerId={trainerId} clientId={clientId} clientName={suggestion.clientName} detail={suggestion.detail} />
        </div>
      )}
      {slots.length === 0 ? (
        <EmptyNote>No tiene un horario fijo. Reservale el día y la hora en que siempre entrena.</EmptyNote>
      ) : (
        <ul>
          {slots.map((s, i) => (
            <li key={s.id} className={`flex min-h-14 items-center justify-between gap-3 py-1.5 ${i === 0 ? "" : "border-t border-line"}`}>
              <span className="text-base font-semibold">{recurringLabel(s.weekday, s.start)}</span>
              <Button variant="outline" size="sm" aria-label={`Quitar ${recurringLabel(s.weekday, s.start)}`} onClick={() => setRemoving(s)}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      )}

      {adding && <ReserveSheet trainerId={trainerId} clientId={clientId} onClose={() => setAdding(false)} />}
      {removing && (
        <Sheet title="Quitar horario fijo" onClose={() => setRemoving(null)}>
          <p className="text-sm leading-5">
            ¿Quitar {recurringLabel(removing.weekday, removing.start)}? Se cancelan las sesiones futuras que se agendaron solas y el espacio vuelve a
            ofrecerse a tus clientes.
          </p>
          <div className="mt-4 flex gap-2.5">
            <Button variant="outline" className="flex-1" onClick={() => setRemoving(null)}>
              Volver
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={() => {
                if (tryAction(() => removeRecurringSlot(trainerId, removing.id), "Horario fijo quitado")) setRemoving(null);
              }}
            >
              Sí, quitar
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function ReserveSheet({ trainerId, clientId, onClose }: { trainerId: string; clientId: string; onClose: () => void }) {
  const { workDays, freeSlotTimes } = getTrainerSettings(trainerId);
  const [day, setDay] = useState<Weekday | null>(null);
  const [start, setStart] = useState<HHMM | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (day === null || start === null) return;
    if (tryAction(() => addRecurringSlot(trainerId, clientId, day, start), "Horario fijo reservado")) onClose();
  }

  return (
    <Sheet title="Reservar horario" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="text-[13px] leading-[18px] text-muted">
          Se agenda solo cada semana mientras tenga paquete. Si falta, se marca como cualquier sesión.
        </p>
        <fieldset className="mt-3">
          <legend className="mb-1.5 text-sm font-semibold">Día</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEK_ORDER.filter((d) => workDays.includes(d)).map((d) => (
              <FilterChip key={d} label={WEEKDAY_SHORT[d]} selected={day === d} onClick={() => setDay(d)} />
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-3">
          <legend className="mb-1.5 text-sm font-semibold">Hora</legend>
          <div className="flex flex-wrap gap-1.5">
            {freeSlotTimes.map((t) => (
              <FilterChip key={t} label={time12(t)} selected={start === t} onClick={() => setStart(t)} />
            ))}
          </div>
        </fieldset>
        <p className="mt-3 min-h-5 text-sm font-semibold">{day !== null && start !== null ? `${WEEKDAY_LONG[day]} · ${time12(start)}` : ""}</p>
        <Button type="submit" full className="mt-2" disabled={day === null || start === null}>
          Guardar
        </Button>
      </form>
    </Sheet>
  );
}
