"use client";

import { useState } from "react";
import type { Routine, RoutineExercise, Weekday } from "@/lib/domain/types";
import { listExerciseWeights, listMyRoutines, today as serviceToday } from "@/lib/services";
import { IconBook, IconChevron, IconPlay } from "@/components/icons";
import { ActionRow, ExerciseCard, ExerciseList, Steps, type RoutineAction } from "@/components/routine/card";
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

export function Rutinas() {
  return <ClientGate>{(token) => <Body token={token} routines={listMyRoutines(token)} />}</ClientGate>;
}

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
                  <ExerciseList
                    exercises={r.exercises}
                    render={(ex, index, number, chip) => (
                      <ExerciseItem key={`${ex.exerciseId}-${index}`} id={`${r.id}-${index}`} number={number} chip={chip} token={token} rest={rest} ex={ex} />
                    )}
                  />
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
  const actionIcon = "h-5 w-5 text-accent-ink";
  const actions: RoutineAction[] = [
    { label: "Cómo hacerlo", icon: <IconBook className={actionIcon} />, expanded: panel === "pasos", onClick: () => toggle("pasos") },
  ];
  if (ex.video) {
    actions.push({
      label: "Video",
      ariaLabel: `Ver video de ${ex.name}`,
      icon: <IconPlay className={actionIcon} />,
      expanded: panel === "video",
      onClick: () => toggle("video"),
    });
  }
  if (ex.restSec) {
    actions.push({ label: "Descanso", ariaLabel: `Descanso ${ex.restSec} s`, icon: <IconTimer />, expanded: resting, onClick: () => rest.start(id, ex.restSec!) });
  }
  actions.push({ label: "Peso", ariaLabel: "Registrar peso", icon: <IconWeight />, expanded: panel === "peso", onClick: () => toggle("peso") });
  return (
    <ExerciseCard number={number} name={ex.name} line={ex} chip={chip} note={ex.note}>
      <ActionRow actions={actions} />
      {resting && <RestPanel rest={rest} name={ex.name} />}
      {panel === "peso" && <WeightForm token={token} exerciseId={ex.exerciseId} last={logs[0]} onDone={() => setPanel(null)} />}
      <WeightHistory token={token} name={ex.name} logs={logs} />
      {panel === "pasos" && <Steps steps={ex.instructions} />}
      {panel === "video" && ex.video && (
        <div className="mt-3">
          <YouTubeEmbed video={ex.video} exerciseName={ex.name} startOnMount />
        </div>
      )}
    </ExerciseCard>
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
