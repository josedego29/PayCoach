"use client";

import { useState } from "react";
import { TECHNIQUES, type Routine, type RoutineExercise, type Technique, type Weekday } from "@/lib/domain/types";
import { listExerciseWeights, listMyRoutines, today as serviceToday } from "@/lib/services";
import { IconBook, IconChevron, IconPlay } from "@/components/icons";
import { ScreenTitle } from "@/components/ScreenTitle";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { ExampleNote, ClientGate } from "../_components/gate";
import { RestPanel, useRestTimer, type RestTimer } from "../_components/rest-timer";
import { WeightForm, WeightHistory } from "../_components/weight-log";
import { plural } from "../dates";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

function daysLabel(days: Weekday[]): string {
  const names = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAYS[d]);
  if (names.length <= 1) return names[0] ?? "Cualquier día";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

type Group = { key: string; technique: Technique; letter: string | null; items: { ex: RoutineExercise; index: number }[] };

const GROUPED: Technique[] = ["superserie", "biserie", "triserie", "circuito"];

/** Une los ejercicios consecutivos del mismo tipo y letra (superserie, biserie, triserie, circuito). */
function groupExercises(exercises: RoutineExercise[]): Group[] {
  const out: Group[] = [];
  exercises.forEach((ex, index) => {
    const technique = ex.technique ?? "serie";
    const letter = GROUPED.includes(technique) ? (ex.group ?? "A") : null;
    const prev = out[out.length - 1];
    if (prev && letter !== null && prev.technique === technique && prev.letter === letter) prev.items.push({ ex, index });
    else out.push({ key: `${ex.exerciseId}-${index}`, technique, letter, items: [{ ex, index }] });
  });
  return out;
}

export function Rutinas() {
  return <ClientGate>{(token) => <Body token={token} routines={listMyRoutines(token)} />}</ClientGate>;
}

const CARD = "rounded-[20px] border border-line bg-bg shadow-[0_4px_16px_rgba(11,58,70,0.08)]";

function Body({ token, routines }: { token: string; routines: Routine[] }) {
  const rest = useRestTimer();
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const [y, m, d] = serviceToday().split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday;
  const todays = routines.find((r) => r.weekdays.includes(weekday));
  const openId = open === undefined ? (todays?.id ?? routines[0]?.id ?? null) : open;
  return (
    <div>
      <ScreenTitle title="Rutinas" />
      {routines.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line2 p-5 text-center text-sm text-muted">
          Tu coach todavía no te asignó rutinas.
        </p>
      ) : (
        <>
          <div className="mt-2 rounded-[20px] bg-surface2 p-4">
            <p className="font-display text-xl font-semibold leading-7">
              {todays ? `Hoy te toca: ${todays.name}` : "Hoy no tenés rutina asignada"}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {todays
                ? `${plural(todays.exercises.length, "ejercicio", "ejercicios")}. Andá a tu ritmo, uno por uno.`
                : "Aprovechá para descansar, o abrí la que querás repasar."}
            </p>
          </div>
          {routines.map((r) => {
            const isOpen = r.id === openId;
            return (
              <section key={r.id} className="mt-4">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : r.id)}
                  className="flex min-h-14 w-full items-center gap-3 px-1 py-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[22px] font-semibold leading-7">{r.name}</span>
                    <span className="block text-sm text-muted">
                      {daysLabel(r.weekdays)} · {plural(r.exercises.length, "ejercicio", "ejercicios")}
                    </span>
                  </span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface2">
                    <IconChevron className={`h-5 w-5 transition-transform ${isOpen ? "-rotate-90" : "rotate-90"}`} />
                  </span>
                </button>
                {isOpen && (
                  <ul className="mt-2 space-y-3">
                    {groupExercises(r.exercises).map((g) => {
                      const cards = g.items.map(({ ex, index }, i) => (
                        <ExerciseItem
                          key={`${ex.exerciseId}-${index}`}
                          id={`${r.id}-${index}`}
                          number={g.letter ? `${g.letter}${i + 1}` : String(index + 1)}
                          chip={g.letter ? null : TECHNIQUES[g.technique].label}
                          token={token}
                          rest={rest}
                          ex={ex}
                        />
                      ));
                      return g.letter ? (
                        <li key={g.key} className="border-l-4 border-accent pl-3">
                          <p className="mb-2 text-sm font-bold text-accent-ink">
                            {TECHNIQUES[g.technique].label} {g.letter}
                            <span className="block text-[13px] font-normal text-muted">{TECHNIQUES[g.technique].detail}</span>
                          </p>
                          <ul className="space-y-2">{cards}</ul>
                        </li>
                      ) : (
                        cards
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}
      <ExampleNote />
    </div>
  );
}

function ExerciseItem({
  id,
  number,
  chip,
  token,
  rest,
  ex,
}: {
  id: string;
  number: string;
  /** Tipo de ejecución; null dentro de un grupo (ya lo dice el encabezado). */
  chip: string | null;
  token: string;
  rest: RestTimer;
  ex: RoutineExercise;
}) {
  const [panel, setPanel] = useState<"pasos" | "video" | "peso" | null>(null);
  const toggle = (p: "pasos" | "video" | "peso") => setPanel((cur) => (cur === p ? null : p));
  const logs = listExerciseWeights(token, ex.exerciseId);
  const resting = rest.timer?.id === id;
  const action = (on: boolean) =>
    `flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold text-ink ${on ? "bg-surface2" : ""}`;
  return (
    <li className={`${CARD} p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface2 font-display text-sm font-bold text-accent-ink">
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-6">{ex.name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <p className="font-display text-base font-semibold">
              {ex.sets} × {ex.reps}
              {ex.restSec !== null && <span className="text-muted"> · {ex.restSec} s</span>}
            </p>
            {chip && <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent-ink">{chip}</span>}
          </div>
          {ex.note && <p className="mt-1 text-sm text-muted">Nota: {ex.note}</p>}
        </div>
      </div>
      <div className="mt-3 flex gap-1 border-t border-line pt-2">
        <button type="button" aria-expanded={panel === "pasos"} onClick={() => toggle("pasos")} className={action(panel === "pasos")}>
          <IconBook className="h-5 w-5 text-accent-ink" />
          Cómo hacerlo
        </button>
        {ex.video && (
          <button
            type="button"
            aria-label={`Ver video de ${ex.name}`}
            aria-expanded={panel === "video"}
            onClick={() => toggle("video")}
            className={action(panel === "video")}
          >
            <IconPlay className="h-5 w-5 text-accent-ink" />
            Video
          </button>
        )}
        {ex.restSec ? (
          <button
            type="button"
            aria-label={`Descanso ${ex.restSec} s`}
            aria-expanded={resting}
            onClick={() => rest.start(id, ex.restSec!)}
            className={action(resting)}
          >
            <IconTimer />
            Descanso
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Registrar peso"
          aria-expanded={panel === "peso"}
          onClick={() => toggle("peso")}
          className={action(panel === "peso")}
        >
          <IconWeight />
          Peso
        </button>
      </div>
      {resting && <RestPanel rest={rest} name={ex.name} />}
      {panel === "peso" && <WeightForm token={token} exerciseId={ex.exerciseId} last={logs[0]} onDone={() => setPanel(null)} />}
      <WeightHistory token={token} name={ex.name} logs={logs} />
      {panel === "pasos" && (
        <ol className="mt-3 space-y-3">
          {ex.instructions.length === 0 && <li className="text-sm text-muted">Todavía no hay pasos para este ejercicio.</li>}
          {ex.instructions.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm leading-5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {panel === "video" && ex.video && (
        <div className="mt-3">
          <YouTubeEmbed video={ex.video} exerciseName={ex.name} startOnMount />
        </div>
      )}
    </li>
  );
}

const icon = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  className: "h-5 w-5 shrink-0 text-accent-ink",
};

function IconTimer() {
  return (
    <svg {...icon}>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 10v3.5l2.5 1.5M9.5 2.5h5" />
    </svg>
  );
}

function IconWeight() {
  return (
    <svg {...icon}>
      <path d="M3 9v6M6.5 6.5v11M17.5 6.5v11M21 9v6M6.5 12h11" />
    </svg>
  );
}
