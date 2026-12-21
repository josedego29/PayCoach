"use client";

import { useState } from "react";
import type { WeightLog } from "@/lib/domain/types";
import { deleteExerciseWeight, logExerciseWeight } from "@/lib/services";
import { Button } from "@/components/Button";
import { tryAction } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { decimalEs, logDay } from "../dates";

const input =
  "h-12 w-full min-w-0 rounded-xl border-[1.5px] border-line2 bg-transparent px-3.5 text-base text-ink";

const entryText = (l: WeightLog) => `${decimalEs(l.kg)} kg${l.reps !== null ? ` × ${l.reps}` : ""}`;

export function WeightForm({ token, exerciseId, last, onDone }: { token: string; exerciseId: string; last: WeightLog | undefined; onDone: () => void }) {
  const [kg, setKg] = useState(last ? decimalEs(last.kg) : "");
  const [reps, setReps] = useState("");

  function save(e: React.FormEvent) {
    e.preventDefault();
    const weight = Number(kg.trim().replace(",", "."));
    if (!kg.trim() || !Number.isFinite(weight)) {
      showToast("Escribí el peso en kilos, por ejemplo 27,5.", "info");
      return;
    }
    const count = reps.trim() ? Number(reps.trim()) : null;
    if (count !== null && !Number.isInteger(count)) {
      showToast("Las repeticiones van en números enteros.", "info");
      return;
    }
    if (tryAction(() => logExerciseWeight(token, exerciseId, weight, count), "Guardamos tu peso.")) onDone();
  }

  return (
    <form onSubmit={save} className="anim-fade mt-3 flex items-end gap-2 rounded-2xl bg-surface2 p-3">
      <label className="min-w-0 flex-1">
        <span className="mb-1 block text-[13px] text-muted">Peso (kg)</span>
        <input value={kg} onChange={(e) => setKg(e.target.value)} inputMode="decimal" autoComplete="off" className={input} />
      </label>
      <label className="min-w-0 flex-1">
        <span className="mb-1 block text-[13px] text-muted">Reps (opcional)</span>
        <input value={reps} onChange={(e) => setReps(e.target.value)} inputMode="numeric" autoComplete="off" className={input} />
      </label>
      <Button type="submit" size="sm" className="h-12">
        Guardar
      </Button>
    </form>
  );
}

/** Último peso registrado y el historial completo (también se ve en Free). */
export function WeightHistory({ token, name, logs }: { token: string; name: string; logs: WeightLog[] }) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const last = logs[0];
  if (!last) return null;
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm text-muted">
          Último: <strong className="text-ink">{entryText(last)}</strong> · {logDay(last.date)}
        </p>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-11 shrink-0 text-sm font-semibold text-accent-ink"
        >
          {open ? "Ocultar" : "Ver historial"}
        </button>
      </div>
      {open && (
        <ul aria-label={`Historial de ${name}`} className="anim-fade rounded-2xl bg-surface2 px-3">
          {logs.map((l) => (
            <li key={l.id} className="flex min-h-14 items-center gap-2 border-b border-line py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block text-muted">{logDay(l.date)}</span>
                <span className="block font-display text-base font-semibold">{entryText(l)}</span>
              </span>
              {confirming === l.id ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => setConfirming(null)}>
                    No
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      tryAction(() => deleteExerciseWeight(token, l.id), "Registro borrado.");
                      setConfirming(null);
                    }}
                  >
                    Sí, borrar
                  </Button>
                </>
              ) : (
                <Button variant="ghost" size="sm" aria-label={`Borrar ${entryText(l)} del ${logDay(l.date)}`} onClick={() => setConfirming(l.id)}>
                  Borrar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
