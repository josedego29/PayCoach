"use client";

import Link from "next/link";
import { useState } from "react";
import { attempt } from "@/components/run-action";
import { ActionButton } from "@/components/ActionButton";
import { listClientRoutines, deleteRoutine } from "@/lib/services";
import type { Routine, Weekday } from "@/lib/domain/types";

const DAY_LETTER: Record<Weekday, string> = { 0: "D", 1: "L", 2: "M", 3: "K", 4: "J", 5: "V", 6: "S" };
const DAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export function daysLabel(days: Weekday[]): string {
  const sorted = DAY_ORDER.filter((d) => days.includes(d));
  return sorted.length ? sorted.map((d) => DAY_LETTER[d]).join(" ") : "Sin días fijos";
}

function RoutineRow({ routine, clientId, trainerId }: { routine: Routine; clientId: string; trainerId: string }) {
  const [confirming, setConfirming] = useState(false);
  const n = routine.exercises.length;
  return (
    <li className="rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{routine.name}</p>
      <p className="text-sm text-muted">
        {daysLabel(routine.weekdays)} · {n} {n === 1 ? "ejercicio" : "ejercicios"}
      </p>
      {confirming ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm font-medium">¿Eliminar la rutina «{routine.name}»?</p>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="danger"
              label="Sí, eliminar"
              run={() => attempt(() => deleteRoutine(trainerId, routine.id), "Rutina eliminada")}
            />
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-lg border border-edge bg-surface2 px-4 py-2 text-sm font-semibold hover:bg-white/10"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            prefetch={false}
            href={`/t/rutina/?cliente=${encodeURIComponent(clientId)}&id=${encodeURIComponent(routine.id)}`}
            aria-label={`Editar ${routine.name}`}
            className="inline-flex min-h-11 items-center rounded-lg border border-edge bg-surface2 px-4 py-2 text-sm font-semibold hover:bg-white/10"
          >
            Editar
          </Link>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`Eliminar ${routine.name}`}
            className="min-h-11 rounded-lg border border-neg/50 px-4 py-2 text-sm font-semibold text-neg hover:bg-neg/10"
          >
            Eliminar
          </button>
        </div>
      )}
    </li>
  );
}

export function RoutinesSection({ trainerId, clientId }: { trainerId: string; clientId: string }) {
  const routines = listClientRoutines(trainerId, clientId);
  return (
    <section aria-labelledby="sec-rutinas">
      <h2 id="sec-rutinas" className="text-lg font-semibold">
        Rutinas
      </h2>
      {routines.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Todavía no le asignaste rutinas a este cliente.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {routines.map((r) => (
            <RoutineRow key={r.id} routine={r} clientId={clientId} trainerId={trainerId} />
          ))}
        </ul>
      )}
      <Link
        prefetch={false}
        href={`/t/rutina/?cliente=${encodeURIComponent(clientId)}`}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:bg-accent/90 sm:w-auto"
      >
        Asignar rutina
      </Link>
    </section>
  );
}
