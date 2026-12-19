"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ExerciseVideoField } from "@/components/ExerciseVideoField";
import { MuscleIcon } from "@/components/MuscleIcon";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { useRequiredTrainer } from "@/components/useDemo";
import type { LibraryExercise, Weekday } from "@/lib/domain/types";
import {
  assignRoutine,
  getClient,
  getLibraryExercise,
  getRoutineInput,
  updateRoutine,
} from "@/lib/services";
import { LibrarySheet } from "./library-sheet";

const DAYS: { value: Weekday; letter: string; label: string }[] = [
  { value: 1, letter: "L", label: "Lunes" },
  { value: 2, letter: "M", label: "Martes" },
  { value: 3, letter: "K", label: "Miércoles" },
  { value: 4, letter: "J", label: "Jueves" },
  { value: 5, letter: "V", label: "Viernes" },
  { value: 6, letter: "S", label: "Sábado" },
  { value: 0, letter: "D", label: "Domingo" },
];

const REST_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Sin descanso" },
  { value: "30", label: "30 s" },
  { value: "45", label: "45 s" },
  { value: "60", label: "60 s" },
  { value: "90", label: "90 s" },
  { value: "120", label: "120 s" },
];

type Item = { key: number; exerciseId: string; sets: number; reps: string; restSec: number | null; note: string };

const field = "min-h-11 w-full rounded-lg border border-edge bg-surface2 px-3 py-2 text-base text-ink placeholder:text-muted";
const smallBtn =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-lg border border-edge bg-surface2 px-3 text-sm font-semibold hover:bg-white/10 disabled:opacity-40";

let keySeq = 1;

export function RoutineEditorPage() {
  const params = useSearchParams();
  const clientId = params.get("cliente") ?? "";
  const routineId = params.get("id");
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const data = getClient(trainer.id, clientId);
  if (!data) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Cliente no encontrado</h1>
        <Link prefetch={false} href="/t/clientes/" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Volver a clientes
        </Link>
      </div>
    );
  }
  return (
    <RoutineEditor
      key={`${clientId}-${routineId ?? "nueva"}`}
      trainerId={trainer.id}
      clientId={clientId}
      clientName={data.client.name}
      routineId={routineId}
    />
  );
}

function RoutineEditor({
  trainerId,
  clientId,
  clientName,
  routineId,
}: {
  trainerId: string;
  clientId: string;
  clientName: string;
  routineId: string | null;
}) {
  const router = useRouter();
  const [initial] = useState(() => (routineId ? getRoutineInput(trainerId, routineId) : null));
  const [name, setName] = useState(initial?.name ?? "");
  const [days, setDays] = useState<Weekday[]>(initial?.weekdays ?? []);
  const [items, setItems] = useState<Item[]>(() =>
    (initial?.exercises ?? []).map((e) => ({
      key: keySeq++,
      exerciseId: e.exerciseId,
      sets: e.sets,
      reps: e.reps,
      restSec: e.restSec,
      note: e.note ?? "",
    })),
  );
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const backHref = `/t/cliente/?id=${encodeURIComponent(clientId)}`;

  if (routineId && !initial) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Rutina no encontrada</h1>
        <Link prefetch={false} href={backHref} className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Volver al cliente
        </Link>
      </div>
    );
  }

  const patch = (key: number, p: Partial<Item>) => setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const move = (idx: number, dir: -1 | 1) =>
    setItems((l) => {
      const j = idx + dir;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[idx], c[j]] = [c[j], c[idx]];
      return c;
    });
  const toggleDay = (d: Weekday) => setDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]));
  const addExercise = (ex: LibraryExercise) =>
    setItems((l) => [...l, { key: keySeq++, exerciseId: ex.id, sets: 3, reps: "10", restSec: 60, note: "" }]);

  function save() {
    setError(null);
    setSaving(true);
    try {
      const input = {
        name: name.trim(),
        weekdays: days,
        exercises: items.map((i) => ({
          exerciseId: i.exerciseId,
          sets: i.sets,
          reps: i.reps.trim(),
          restSec: i.restSec,
          note: i.note.trim() || null,
        })),
      };
      if (routineId) updateRoutine(trainerId, routineId, input);
      else assignRoutine(trainerId, clientId, input);
      showToast(routineId ? "Rutina actualizada" : `Rutina asignada a ${clientName}`);
      router.push(backHref);
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-32">
      <header>
        <Link prefetch={false} href={backHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline">
          ← {clientName}
        </Link>
        <h1 className="text-2xl font-bold">{routineId ? "Editar rutina" : "Asignar rutina"}</h1>
        <p className="text-sm text-muted">Para {clientName}</p>
      </header>

      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Nombre de la rutina</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="Ej.: Día A — Tren inferior"
          className={field}
        />
      </label>

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Días</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d) => (
            <button
              key={d.value}
              type="button"
              aria-pressed={days.includes(d.value)}
              aria-label={d.label}
              onClick={() => toggleDay(d.value)}
              className={`h-11 w-11 rounded-full border text-sm font-bold ${
                days.includes(d.value) ? "border-accent bg-accent text-bg" : "border-edge bg-surface2 text-ink"
              }`}
            >
              {d.letter}
            </button>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="sec-ejercicios" className="space-y-3">
        <h2 id="sec-ejercicios" className="text-lg font-semibold">
          Ejercicios
        </h2>
        {items.length === 0 && <p className="text-sm text-muted">Todavía no agregaste ejercicios.</p>}
        <ul className="space-y-3">
          {items.map((it, idx) => {
            const lib = getLibraryExercise(it.exerciseId);
            const title = lib?.nameEs ?? "Ejercicio";
            return (
              <li key={it.key} className="space-y-3 rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-center gap-3">
                  {lib && (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                      <MuscleIcon muscle={lib.muscle} category={lib.category} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{title}</p>
                    {lib && <p className="text-sm text-muted">{lib.muscle} · {lib.equipment}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span id={`sets-${it.key}`} className="mb-1 block text-sm text-muted">
                      Series
                    </span>
                    <div className="flex items-center gap-2" role="group" aria-labelledby={`sets-${it.key}`}>
                      <button
                        type="button"
                        className={smallBtn}
                        aria-label={`Menos series de ${title}`}
                        disabled={it.sets <= 1}
                        onClick={() => patch(it.key, { sets: it.sets - 1 })}
                      >
                        −
                      </button>
                      <output aria-live="polite" className="w-6 text-center text-lg font-bold tabular-nums">
                        {it.sets}
                      </output>
                      <button
                        type="button"
                        className={smallBtn}
                        aria-label={`Más series de ${title}`}
                        disabled={it.sets >= 10}
                        onClick={() => patch(it.key, { sets: it.sets + 1 })}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-sm text-muted">Repeticiones</span>
                    <input
                      value={it.reps}
                      maxLength={12}
                      onChange={(e) => patch(it.key, { reps: e.target.value })}
                      placeholder="10 o 8-12"
                      aria-label={`Repeticiones de ${title}`}
                      className={field}
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-sm text-muted">Descanso</span>
                  <select
                    value={it.restSec === null ? "" : String(it.restSec)}
                    onChange={(e) => patch(it.key, { restSec: e.target.value === "" ? null : Number(e.target.value) })}
                    aria-label={`Descanso de ${title}`}
                    className={field}
                  >
                    {REST_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm text-muted">Nota (opcional)</span>
                  <input
                    value={it.note}
                    maxLength={120}
                    onChange={(e) => patch(it.key, { note: e.target.value })}
                    aria-label={`Nota para ${title}`}
                    className={field}
                  />
                </label>
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-accent">
                    Video de {title}
                  </summary>
                  <div className="pt-2">
                    <ExerciseVideoField trainerId={trainerId} exerciseId={it.exerciseId} exerciseName={title} />
                  </div>
                </details>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={smallBtn} disabled={idx === 0} aria-label={`Subir ${title}`} onClick={() => move(idx, -1)}>
                    Subir
                  </button>
                  <button
                    type="button"
                    className={smallBtn}
                    disabled={idx === items.length - 1}
                    aria-label={`Bajar ${title}`}
                    onClick={() => move(idx, 1)}
                  >
                    Bajar
                  </button>
                  <button
                    type="button"
                    className={`${smallBtn} border-neg/50 text-neg`}
                    aria-label={`Quitar ${title}`}
                    onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => setSheet(true)}
          className="min-h-11 w-full rounded-lg border border-accent px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/10"
        >
          Agregar ejercicio
        </button>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto w-full max-w-3xl space-y-2">
          {error && (
            <p role="alert" className="rounded-lg bg-neg/10 px-3 py-2 text-sm font-medium text-neg">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="min-h-11 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:bg-accent/90 disabled:opacity-60"
          >
            {saving ? "Un momento…" : routineId ? "Guardar cambios" : "Guardar y asignar"}
          </button>
        </div>
      </div>

      {sheet && <LibrarySheet trainerId={trainerId} onAdd={addExercise} onClose={() => setSheet(false)} />}
    </div>
  );
}
