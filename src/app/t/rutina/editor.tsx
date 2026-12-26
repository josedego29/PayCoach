"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";
import { ExerciseLibrary } from "@/components/ExerciseLibrary";
import { ExerciseVideoField } from "@/components/ExerciseVideoField";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { IconArrowDown, IconArrowLeft, IconArrowUp, IconCheck, IconPlus, IconStar, IconTrash } from "@/components/icons";
import { errorMessage } from "@/components/run-action";
import { FixedBar, MissingState } from "@/components/Section";
import { ActionRow, ExerciseCard, GroupBlock } from "@/components/routine/card";
import { GROUP_LETTERS, groupRuns, isGrouped } from "@/components/technique";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { WEEK_ORDER, WEEKDAY_SHORT } from "@/components/dates";
import { TECHNIQUES, type RoutineInput, type Technique, type Weekday } from "@/lib/domain/types";
import {
  assignRoutine,
  createFavorite,
  getFavorite,
  getLibraryExercise,
  getRoutineInput,
  isRoutineFavorite,
  updateFavorite,
  updateRoutine,
} from "@/lib/services";
import Link from "next/link";

type Row = { exerciseId: string; technique: Technique; group: string; sets: string; reps: string; rest: string; note: string };
type Draft = { name: string; weekdays: Weekday[]; rows: Row[] };

function toDraft(input: RoutineInput): Draft {
  return {
    name: input.name,
    weekdays: input.weekdays,
    rows: input.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      technique: e.technique ?? "serie",
      group: e.group ?? "A",
      sets: String(e.sets),
      reps: e.reps,
      rest: e.restSec === null ? "" : String(e.restSec),
      note: e.note ?? "",
    })),
  };
}

function toInput(d: Draft): RoutineInput {
  return {
    name: d.name.trim(),
    weekdays: d.weekdays,
    exercises: d.rows.map((r) => ({
      exerciseId: r.exerciseId,
      technique: r.technique,
      group: isGrouped(r.technique) ? r.group : null,
      sets: Number(r.sets),
      reps: r.reps.trim(),
      restSec: r.rest.trim() === "" ? null : Number(r.rest),
      note: r.note.trim() || null,
    })),
  };
}

const newRow = (exerciseId: string): Row => ({ exerciseId, technique: "serie", group: "A", sets: "3", reps: "10", rest: "60", note: "" });

export function RoutineEditorPage() {
  const sp = useSearchParams();
  const clienteId = sp.get("cliente");
  const routineId = sp.get("id");
  const favId = sp.get("favorita");
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;

  let initial: Draft = { name: "", weekdays: [], rows: [] };
  let starred = false;
  let missing = false;
  if (favId) {
    const f = getFavorite(trainerId, favId);
    if (f) {
      initial = toDraft(f);
      starred = true;
    } else missing = true;
  } else if (routineId) {
    const r = getRoutineInput(trainerId, routineId);
    if (r) {
      initial = toDraft(r);
      starred = isRoutineFavorite(trainerId, routineId);
    } else missing = true;
  }
  const back = clienteId ? `/t/cliente/?id=${clienteId}` : "/t/rutinas/";
  if (missing) {
    return <MissingState title="No encontramos esa rutina" text="Puede que se haya eliminado." href={back} label="Volver" />;
  }
  return (
    <EditorForm
      key={`${favId}-${routineId}-${clienteId}`}
      trainerId={trainerId}
      initial={initial}
      initialStar={starred}
      clienteId={clienteId}
      routineId={routineId}
      favId={favId}
      back={back}
    />
  );
}

function EditorForm({
  trainerId,
  initial,
  initialStar,
  clienteId,
  routineId,
  favId,
  back,
}: {
  trainerId: string;
  initial: Draft;
  initialStar: boolean;
  clienteId: string | null;
  routineId: string | null;
  favId: string | null;
  back: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(initial);
  const [star, setStar] = useState(initialStar);
  const [picking, setPicking] = useState(false);
  const isNew = !routineId && !favId;
  const favoriteMode = Boolean(favId) || (!clienteId && !routineId);

  const patchRow = (i: number, p: Partial<Row>) => setDraft((d) => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) }));
  const toggleDay = (day: Weekday) =>
    setDraft((d) => ({ ...d, weekdays: d.weekdays.includes(day) ? d.weekdays.filter((x) => x !== day) : [...d.weekdays, day] }));

  /** Al elegir un tipo agrupado: se une al de arriba si es del mismo tipo; si no, abre la siguiente letra libre. */
  function setTechnique(i: number, technique: Technique) {
    setDraft((d) => {
      let group = d.rows[i].group;
      if (isGrouped(technique)) {
        const above = d.rows[i - 1];
        const used = d.rows.filter((r, j) => j !== i && isGrouped(r.technique)).map((r) => r.group);
        group = above && above.technique === technique ? above.group : (GROUP_LETTERS.find((l) => !used.includes(l)) ?? "H");
      }
      return { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, technique, group } : r)) };
    });
  }

  function move(i: number, delta: -1 | 1) {
    setDraft((d) => {
      const rows = [...d.rows];
      [rows[i], rows[i + delta]] = [rows[i + delta], rows[i]];
      return { ...d, rows };
    });
  }

  function save() {
    try {
      const input = toInput(draft);
      if (favId) updateFavorite(trainerId, favId, input);
      else if (!clienteId) createFavorite(trainerId, input);
      else if (routineId) updateRoutine(trainerId, routineId, input, { favorite: star });
      else assignRoutine(trainerId, clienteId, input, { favorite: star });
      showToast(favoriteMode ? "Plan guardado" : "Rutina guardada");
      router.push(back);
    } catch (e) {
      showToast(errorMessage(e), "info");
    }
  }

  const card = (r: Row, i: number, number: string) => {
    const ex = getLibraryExercise(trainerId, r.exerciseId);
    const name = ex?.nameEs ?? "ejercicio";
    return (
      <ExerciseCard as="div" key={`${r.exerciseId}-${i}`} number={number} name={ex?.nameEs ?? "Ejercicio"} subtitle={ex ? `${ex.muscle} · ${ex.equipment}` : undefined}>
        <div role="group" aria-label={`Tipo de ejecución de ${name}`} className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1">
          {(Object.keys(TECHNIQUES) as Technique[]).map((t) => (
            <FilterChip key={t} label={TECHNIQUES[t].label} selected={r.technique === t} onClick={() => setTechnique(i, t)} />
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">{TECHNIQUES[r.technique].detail}</p>
        {isGrouped(r.technique) && (
          <div role="group" aria-label={`Grupo de ${name}`} className="mt-2 flex items-center gap-1">
            <span className="mr-1 text-[13px] font-semibold text-muted">Grupo</span>
            {GROUP_LETTERS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={r.group === l}
                onClick={() => patchRow(i, { group: l })}
                className={`h-11 min-w-0 flex-1 rounded-lg text-sm font-bold ${r.group === l ? "bg-accent text-on-accent" : "bg-bg text-ink"}`}
              >
                {l}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <Num label="Series" value={r.sets} onChange={(v) => patchRow(i, { sets: v })} mode="numeric" />
          <Num label="Reps" value={r.reps} onChange={(v) => patchRow(i, { reps: v })} mode="text" />
          <Num label="Descanso (s)" value={r.rest} onChange={(v) => patchRow(i, { rest: v })} mode="numeric" />
        </div>
        <div className="mt-2.5">
          <Field label="Nota">
            {(id) => <input id={id} className={`${inputClass} h-12 bg-bg text-[15px]`} value={r.note} onChange={(e) => patchRow(i, { note: e.target.value })} />}
          </Field>
        </div>
        {ex && (
          <details className="mt-1">
            <summary className="flex h-11 cursor-pointer items-center text-[13px] font-semibold text-muted">Video del ejercicio</summary>
            <div className="pb-1 pt-1">
              <ExerciseVideoField trainerId={trainerId} exerciseId={ex.id} exerciseName={ex.nameEs} />
            </div>
          </details>
        )}
        <ActionRow
          actions={[
            { label: "Subir", ariaLabel: `Subir ${name}`, icon: <IconArrowUp className="h-5 w-5 text-accent-ink" />, disabled: i === 0, onClick: () => move(i, -1) },
            {
              label: "Bajar",
              ariaLabel: `Bajar ${name}`,
              icon: <IconArrowDown className="h-5 w-5 text-accent-ink" />,
              disabled: i === draft.rows.length - 1,
              onClick: () => move(i, 1),
            },
            {
              label: "Quitar",
              ariaLabel: `Quitar ${name}`,
              icon: <IconTrash className="h-5 w-5" />,
              danger: true,
              onClick: () => setDraft((d) => ({ ...d, rows: d.rows.filter((_, j) => j !== i) })),
            },
          ]}
        />
      </ExerciseCard>
    );
  };

  const title = favoriteMode ? (isNew ? "Nuevo plan" : "Editar plan") : isNew ? "Nueva rutina" : "Editar rutina";

  return (
    <>
      <div className="flex h-14 items-center gap-2">
        <Link prefetch={false} href={back} aria-label="Volver sin guardar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface">
          <IconArrowLeft className="h-[22px] w-[22px]" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-display text-xl font-semibold">{title}</h1>
        <button
          type="button"
          disabled={favoriteMode}
          onClick={() => setStar((x) => !x)}
          aria-pressed={star}
          aria-label={star ? "Es favorita" : "Marcar como favorita"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
        >
          <IconStar className={`h-5 w-5 ${star || favoriteMode ? "fill-warn text-warn" : "text-muted"}`} />
        </button>
      </div>

      <div className="mt-2 flex flex-col gap-4">
        <Field label={favoriteMode ? "Nombre del plan" : "Nombre de la rutina"}>
          {(id) => <input id={id} className={`${inputClass} font-semibold`} value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} placeholder="Tren superior A" />}
        </Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">Días</p>
          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_ORDER.map((d) => {
              const on = draft.weekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(d)}
                  className={`h-12 rounded-[14px] border-[1.5px] text-[13px] font-bold ${
                    on ? "border-accent bg-accent text-on-accent" : "border-line2 bg-surface text-ink"
                  }`}
                >
                  {WEEKDAY_SHORT[d]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-6 flex min-h-11 items-center justify-between">
        <h2 className="font-display text-xl font-semibold">Ejercicios</h2>
        <Button size="sm" onClick={() => setPicking(true)}>
          <IconPlus className="h-4 w-4" /> Agregar
        </Button>
      </div>
      {draft.rows.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line2 px-4 py-4 text-sm text-muted">Todavía no hay ejercicios. Tocá Agregar para abrir la biblioteca.</p>
      )}
      <div className="mt-2 flex flex-col gap-3">
        {groupRuns(draft.rows, (r) => r).map((run) => {
          const cards = run.items.map((r, k) => card(r, run.start + k, run.group ? `${run.group}${k + 1}` : String(run.start + k + 1)));
          if (run.group === null) return cards;
          return (
            <GroupBlock as="section" key={`g-${run.start}`} technique={run.technique} letter={run.group}>
              {cards}
            </GroupBlock>
          );
        })}
      </div>
      <div className="h-24" />
      <FixedBar>
        <Button full onClick={save}>
          <IconCheck className="h-5 w-5" /> {favoriteMode ? "Guardar plan" : "Guardar rutina"}
        </Button>
      </FixedBar>

      {picking && (
        <div data-theme="coach" className="fixed inset-0 z-40 overflow-y-auto bg-bg text-ink" role="dialog" aria-modal="true" aria-label="Biblioteca de ejercicios">
          <div className="mx-auto w-full max-w-md px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
            <ExerciseLibrary
              trainerId={trainerId}
              mode="pick"
              onClose={() => setPicking(false)}
              onConfirm={(ids) => {
                setDraft((d) => ({ ...d, rows: [...d.rows, ...ids.map(newRow)] }));
                setPicking(false);
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Num({ label, value, onChange, mode }: { label: string; value: string; onChange: (v: string) => void; mode: "numeric" | "text" }) {
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          inputMode={mode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} h-[52px] bg-bg px-2 text-center font-display text-lg font-semibold`}
        />
      )}
    </Field>
  );
}
