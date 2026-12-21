"use client";

import { useState } from "react";
import { BackHeader } from "./BackHeader";
import { Button } from "./Button";
import { ExerciseVideoField } from "./ExerciseVideoField";
import { Field, inputClass } from "./Field";
import { FilterChip } from "./FilterChip";
import { IconCheck, IconLink, IconPlus, IconSearch } from "./icons";
import { MuscleIcon } from "./MuscleIcon";
import { ProLock } from "./Pro";
import { errorMessage } from "./run-action";
import { EmptyNote } from "./Section";
import { showToast } from "./toast";
import { useDemo } from "./useDemo";
import { MUSCLE_GROUPS, type LibraryExercise, type MuscleGroup } from "@/lib/domain/types";
import {
  countLibrary,
  createExercise,
  getLibraryExercise,
  isPro,
  listEquipmentOptions,
  listExerciseLibrary,
  setExerciseVideo,
} from "@/lib/services";

/**
 * Biblioteca de ejercicios (la usan /t/biblioteca/ y la hoja del editor de rutinas).
 * Props: trainerId; mode "browse" (al tocar un ejercicio abre su detalle con pasos y video) o
 * "pick" (selección múltiple + link de YouTube + botón "Agregar a la rutina"); backHref/backLabel
 * (browse) u onClose (pick) para volver; onConfirm(ids) en modo pick.
 */
export function ExerciseLibrary({
  trainerId,
  mode,
  backHref,
  backLabel,
  onClose,
  onConfirm,
}: {
  trainerId: string;
  mode: "browse" | "pick";
  backHref?: string;
  backLabel?: string;
  onClose?: () => void;
  onConfirm?: (ids: string[]) => void;
}) {
  useDemo();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [link, setLink] = useState("");

  const total = countLibrary(trainerId);
  const items = listExerciseLibrary(trainerId, {
    query: query.trim() || undefined,
    muscle: muscle ?? undefined,
    equipment: equipment ?? undefined,
  });
  const equipments = listEquipmentOptions(trainerId);
  const pro = isPro(trainerId);

  if (detailId) {
    const ex = getLibraryExercise(trainerId, detailId);
    return <ExerciseDetail trainerId={trainerId} exercise={ex} onBack={() => setDetailId(null)} />;
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function confirm() {
    if (selected.length === 0) {
      showToast("Elegí al menos un ejercicio", "info");
      return;
    }
    if (link.trim()) {
      if (selected.length !== 1) {
        showToast("El link de YouTube va con un solo ejercicio a la vez", "info");
        return;
      }
      try {
        setExerciseVideo(trainerId, selected[0], link.trim());
      } catch (e) {
        showToast(errorMessage(e), "info");
        return;
      }
    }
    onConfirm?.(selected);
  }

  return (
    <div className={mode === "pick" ? "pb-56" : "pb-4"}>
      {mode === "pick" ? (
        <BackHeader onBack={onClose} label="Biblioteca" right={<span className="text-[13px] text-muted">{total} ejercicios</span>} />
      ) : (
        <BackHeader href={backHref ?? "/t/ajustes/"} label={backLabel ?? "Ajustes"} />
      )}
      {mode === "browse" && (
        <div className="mt-1">
          <h1 className="font-display text-[30px] font-semibold leading-9">Biblioteca</h1>
          <p className="text-sm text-muted">{total} ejercicios</p>
        </div>
      )}

      <div className="relative mt-3">
        <IconSearch className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
        <input
          type="search"
          aria-label="Buscar ejercicio"
          placeholder="Buscar ejercicio"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputClass} pl-12`}
        />
      </div>

      <ChipRow label="Músculo">
        <FilterChip label="Todos" selected={muscle === null} onClick={() => setMuscle(null)} />
        {MUSCLE_GROUPS.map((m) => (
          <FilterChip key={m} label={m} selected={muscle === m} onClick={() => setMuscle(muscle === m ? null : m)} />
        ))}
      </ChipRow>
      <ChipRow label="Equipo">
        <FilterChip label="Todo" selected={equipment === null} onClick={() => setEquipment(null)} />
        {equipments.map((q) => (
          <FilterChip key={q} label={q} selected={equipment === q} onClick={() => setEquipment(equipment === q ? null : q)} />
        ))}
      </ChipRow>

      {pro ? (
        <>
          <button
            type="button"
            onClick={() => setCreating((c) => !c)}
            aria-expanded={creating}
            className="mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line2 text-[15px] font-semibold text-accent-ink"
          >
            <IconPlus className="h-5 w-5" /> Crear ejercicio nuevo
          </button>
          {creating && (
            <NewExerciseForm
              trainerId={trainerId}
              onDone={(ex) => {
                setCreating(false);
                if (mode === "pick") setSelected((s) => [...s, ex.id]);
              }}
            />
          )}
        </>
      ) : (
        <ProLock feature="ejercicios_propios" className="mt-3">
          <button type="button" disabled className="flex h-11 items-center gap-2 text-[15px] font-semibold opacity-60">
            <IconPlus className="h-5 w-5" /> Crear ejercicio nuevo
          </button>
        </ProLock>
      )}

      <ul className="mt-3 flex flex-col gap-2.5">
        {items.length === 0 && <EmptyNote>No hay ejercicios con esos filtros.</EmptyNote>}
        {items.map((ex) => {
          const on = selected.includes(ex.id);
          const row = (
            <>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-bg text-accent-ink">
                <MuscleIcon muscle={ex.muscle} category={ex.category} className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-base font-semibold">{ex.nameEs}</span>
                <span className="block truncate text-[13px] text-muted">
                  {ex.muscle} · {ex.equipment}
                </span>
              </span>
              {mode === "pick" && (
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                    on ? "border-accent bg-accent text-on-accent" : "border-line2"
                  }`}
                >
                  {on && <IconCheck className="h-4 w-4 [stroke-width:2.6]" />}
                </span>
              )}
            </>
          );
          return (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => (mode === "pick" ? toggle(ex.id) : setDetailId(ex.id))}
                aria-pressed={mode === "pick" ? on : undefined}
                className={`flex min-h-[72px] w-full items-center gap-3 rounded-[18px] border px-3 ${
                  on ? "border-accent bg-accent/10" : "border-line bg-surface"
                }`}
              >
                {row}
              </button>
            </li>
          );
        })}
      </ul>

      {mode === "pick" && (
        <div className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md rounded-t-3xl border-t border-line bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
          <label htmlFor="lib-yt" className="text-[13px] font-semibold text-muted">
            Link de YouTube (opcional)
          </label>
          <div className="relative mt-1.5">
            <IconLink className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
            <input
              id="lib-yt"
              type="url"
              inputMode="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="Pegá el link acá"
              className={`${inputClass} bg-bg pl-12`}
            />
          </div>
          <Button full className="mt-3" onClick={confirm}>
            <IconPlus className="h-5 w-5" /> Agregar a la rutina{selected.length > 1 ? ` (${selected.length})` : ""}
          </Button>
        </div>
      )}
    </div>
  );
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="-mx-5 mt-3 flex items-center gap-2 overflow-x-auto px-5" role="group" aria-label={label}>
      <span className="shrink-0 text-[13px] font-semibold text-muted">{label}</span>
      {children}
    </div>
  );
}

function ExerciseDetail({ trainerId, exercise, onBack }: { trainerId: string; exercise: LibraryExercise | null; onBack: () => void }) {
  return (
    <div className="pb-4">
      <BackHeader onBack={onBack} label="Biblioteca" />
      {!exercise ? (
        <EmptyNote>No encontramos ese ejercicio.</EmptyNote>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-3">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-surface text-accent-ink">
              <MuscleIcon muscle={exercise.muscle} category={exercise.category} className="h-7 w-7" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-semibold leading-7">{exercise.nameEs}</h1>
              <p className="text-sm text-muted">
                {exercise.muscle} · {exercise.equipment}
              </p>
            </div>
          </div>
          <h2 className="mt-6 font-display text-lg font-semibold">Cómo hacerlo</h2>
          <ol className="mt-2 flex flex-col gap-2">
            {exercise.instructions.map((s, i) => (
              <li key={i} className="flex gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3 text-sm leading-5">
                <span className="font-display font-bold text-accent-ink">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-6">
            <ExerciseVideoField trainerId={trainerId} exerciseId={exercise.id} exerciseName={exercise.nameEs} />
          </div>
        </>
      )}
    </div>
  );
}

function NewExerciseForm({ trainerId, onDone }: { trainerId: string; onDone: (ex: LibraryExercise) => void }) {
  const [name, setName] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup>("Pecho");
  const [equipment, setEquipment] = useState("");
  const [steps, setSteps] = useState("");
  const [yt, setYt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const options = listEquipmentOptions(trainerId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const ex = createExercise(trainerId, {
        nameEs: name,
        muscle,
        equipment: equipment.trim() || "Peso corporal",
        instructions: steps.split("\n").map((s) => s.trim()).filter(Boolean),
        youtubeUrl: yt.trim() || null,
      });
      showToast("Ejercicio creado");
      onDone(ex);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-4">
      <Field label="Nombre del ejercicio">{(id) => <input id={id} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Músculo">
        {(id) => (
          <select id={id} className={inputClass} value={muscle} onChange={(e) => setMuscle(e.target.value as MuscleGroup)}>
            {MUSCLE_GROUPS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Equipo">
        {(id) => (
          <>
            <input id={id} className={inputClass} list={`${id}-eq`} value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="Peso corporal" />
            <datalist id={`${id}-eq`}>
              {options.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      <Field label="Pasos (uno por línea)">
        {(id) => (
          <textarea id={id} rows={4} value={steps} onChange={(e) => setSteps(e.target.value)} className={`${inputClass} h-auto py-3`} />
        )}
      </Field>
      <Field label="Link de YouTube (opcional)">
        {(id) => <input id={id} type="url" inputMode="url" className={inputClass} value={yt} onChange={(e) => setYt(e.target.value)} placeholder="https://youtu.be/…" />}
      </Field>
      {error && (
        <p role="alert" className="text-sm font-medium text-neg">
          {error}
        </p>
      )}
      <Button type="submit" full>
        Guardar ejercicio
      </Button>
    </form>
  );
}
