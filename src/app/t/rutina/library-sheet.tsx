"use client";

import { useEffect, useRef, useState } from "react";
import { ExerciseVideoField } from "@/components/ExerciseVideoField";
import { MuscleIcon } from "@/components/MuscleIcon";
import { MUSCLE_GROUPS, type LibraryExercise, type MuscleGroup } from "@/lib/domain/types";
import { listEquipmentOptions, listExerciseLibrary } from "@/lib/services";

const LEVEL_LABEL = { principiante: "Principiante", intermedio: "Intermedio" } as const;
const field =
  "min-h-11 w-full rounded-lg border border-edge bg-surface2 px-3 py-2 text-base text-ink placeholder:text-muted";

export function LibrarySheet({
  trainerId,
  onAdd,
  onClose,
}: {
  trainerId: string;
  onAdd: (exercise: LibraryExercise) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | "">("");
  const [equipment, setEquipment] = useState("");
  const [selected, setSelected] = useState<LibraryExercise | null>(null);
  const [added, setAdded] = useState(0);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const equipmentOptions = listEquipmentOptions();
  const results = listExerciseLibrary({
    query: query.trim() || undefined,
    muscle: muscle || undefined,
    equipment: equipment || undefined,
  });

  function add(ex: LibraryExercise) {
    onAdd(ex);
    setAdded((n) => n + 1);
    setJustAdded(ex.nameEs);
    setSelected(null);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca de ejercicios"
      className="fixed inset-0 z-50 flex flex-col bg-bg"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div>
          <h2 className="text-lg font-bold">Biblioteca de ejercicios</h2>
          <p className="text-sm text-muted" aria-live="polite">
            {added} {added === 1 ? "agregado" : "agregados"}
            {justAdded ? ` · «${justAdded}» listo` : ""}
          </p>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:bg-accent/90"
        >
          {added > 0 ? "Listo" : "Cerrar"}
        </button>
      </div>

      {selected ? (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="min-h-11 text-sm font-semibold text-accent underline"
          >
            ← Volver a la biblioteca
          </button>
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <MuscleIcon muscle={selected.muscle} category={selected.category} className="h-7 w-7" />
            </span>
            <div>
              <h3 className="text-xl font-bold">{selected.nameEs}</h3>
              <p className="text-sm text-muted">
                {selected.muscle} · {selected.equipment} · {LEVEL_LABEL[selected.level]}
              </p>
              {selected.secondaryMuscles.length > 0 && (
                <p className="text-sm text-muted">También trabaja: {selected.secondaryMuscles.join(", ")}</p>
              )}
            </div>
          </div>
          <div>
            <h4 className="font-semibold">Instrucciones</h4>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
              {selected.instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
          <ExerciseVideoField trainerId={trainerId} exerciseId={selected.id} exerciseName={selected.nameEs} />
          <button
            type="button"
            onClick={() => add(selected)}
            className="min-h-11 w-full rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:bg-accent/90"
          >
            Agregar
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-3 border-b border-line px-4 py-3">
            <label className="block">
              <span className="sr-only">Buscar ejercicio</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar ejercicio"
                className={field}
              />
            </label>
            <div role="group" aria-label="Filtrar por músculo" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {(["", ...MUSCLE_GROUPS] as const).map((m) => (
                <button
                  key={m || "todos"}
                  type="button"
                  aria-pressed={muscle === m}
                  onClick={() => setMuscle(m)}
                  className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${
                    muscle === m ? "border-accent bg-accent text-bg" : "border-edge bg-surface2 text-ink"
                  }`}
                >
                  {m || "Todos"}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block text-sm text-muted">Equipo</span>
              <select value={equipment} onChange={(e) => setEquipment(e.target.value)} className={field}>
                <option value="">Todo el equipo</option>
                {equipmentOptions.map((eq) => (
                  <option key={eq} value={eq}>
                    {eq}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-3">
            {results.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No hay ejercicios con esos filtros.</p>
            ) : (
              <ul className="space-y-2">
                {results.map((ex) => (
                  <li key={ex.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(ex)}
                      className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left hover:bg-surface2"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                        <MuscleIcon muscle={ex.muscle} category={ex.category} />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold">{ex.nameEs}</span>
                        <span className="block text-sm text-muted">
                          {ex.muscle} · {ex.equipment} · {LEVEL_LABEL[ex.level]}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      <p className="border-t border-line px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 text-center text-xs text-muted">
        Ejercicios basados en free-exercise-db (dominio público)
      </p>
    </div>
  );
}
