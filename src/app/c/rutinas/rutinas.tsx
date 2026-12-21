"use client";

import { useState } from "react";
import type { Routine, RoutineExercise, Weekday } from "@/lib/domain/types";
import { getClientHome, listExerciseWeights, listMyRoutines } from "@/lib/services";
import { IconBook, IconPlay } from "@/components/icons";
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

function repsLabel(reps: string): string {
  return /^\d+(-\d+)?$/.test(reps) ? `${reps} repeticiones` : reps;
}

export function Rutinas() {
  return (
    <ClientGate>
      {(token) => <Body token={token} pro={getClientHome(token)?.pro ?? false} routines={listMyRoutines(token)} />}
    </ClientGate>
  );
}

function Body({ token, pro, routines }: { token: string; pro: boolean; routines: Routine[] }) {
  const rest = useRestTimer();
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const openId = open === undefined ? (routines[0]?.id ?? null) : open;
  return (
    <div>
      <ScreenTitle title="Rutinas" />
      {routines.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-line2 p-5 text-center text-sm text-muted">
          Tu coach todavía no te asignó rutinas.
        </p>
      ) : (
        <div className="mt-2">
          {routines.map((r) => {
            const isOpen = r.id === openId;
            return (
              <section key={r.id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : r.id)}
                  className="flex min-h-16 w-full items-center gap-3 py-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[22px] font-semibold leading-7">{r.name}</span>
                    <span className="block text-sm text-muted">
                      {daysLabel(r.weekdays)} · {plural(r.exercises.length, "ejercicio", "ejercicios")}
                    </span>
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={`h-6 w-6 shrink-0 text-ink transition-transform ${isOpen ? "rotate-180" : ""}`}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {isOpen && (
                  <ul>
                    {r.exercises.map((ex, i) => (
                      <ExerciseItem
                        key={`${ex.exerciseId}-${i}`}
                        id={`${r.id}-${i}`}
                        token={token}
                        pro={pro}
                        rest={rest}
                        ex={ex}
                      />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      <ExampleNote />
    </div>
  );
}

function ExerciseItem({ id, token, pro, rest, ex }: { id: string; token: string; pro: boolean; rest: RestTimer; ex: RoutineExercise }) {
  const [panel, setPanel] = useState<"pasos" | "video" | "peso" | null>(null);
  const toggle = (p: "pasos" | "video" | "peso") => setPanel((cur) => (cur === p ? null : p));
  const logs = listExerciseWeights(token, ex.exerciseId);
  const resting = rest.timer?.id === id;
  const btn =
    "flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] border-line2 text-sm font-semibold text-ink";
  return (
    <li className="border-t border-line py-4">
      <p className="text-[17px] font-semibold leading-6">{ex.name}</p>
      <p className="mt-0.5 text-sm text-muted">
        {plural(ex.sets, "serie", "series")} · {repsLabel(ex.reps)}
        {ex.restSec !== null && ` · ${ex.restSec} s de descanso`}
      </p>
      {ex.note && <p className="mt-0.5 text-sm text-muted">Nota: {ex.note}</p>}
      <div className="mt-3 flex gap-2.5">
        <button type="button" aria-expanded={panel === "pasos"} onClick={() => toggle("pasos")} className={btn}>
          <IconBook className="h-[18px] w-[18px] text-accent-ink" />
          Cómo hacerlo
        </button>
        {ex.video && (
          <button type="button" aria-expanded={panel === "video"} onClick={() => toggle("video")} className={btn}>
            <IconPlay className="h-[18px] w-[18px] text-accent-ink" />
            Ver video
          </button>
        )}
      </div>
      <div className="mt-2.5 flex gap-2.5">
        {ex.restSec ? (
          <button type="button" aria-expanded={resting} onClick={() => rest.start(id, ex.restSec!)} className={btn}>
            <IconTimer />
            Descanso {ex.restSec} s
          </button>
        ) : null}
        {pro ? (
          <button type="button" aria-expanded={panel === "peso"} onClick={() => toggle("peso")} className={btn}>
            <IconWeight />
            Registrar peso
          </button>
        ) : (
          <button type="button" disabled aria-label="Registrar peso: disponible en Pro" className={`${btn} border-dashed text-muted!`}>
            Disponible en Pro
          </button>
        )}
      </div>
      {!pro && <p className="mt-1.5 text-[13px] text-muted">Tu coach puede activarlo con Flexivo PRO.</p>}
      {resting && <RestPanel rest={rest} name={ex.name} />}
      {pro && panel === "peso" && <WeightForm token={token} exerciseId={ex.exerciseId} last={logs[0]} onDone={() => setPanel(null)} />}
      <WeightHistory token={token} name={ex.name} logs={logs} />
      {panel === "pasos" && (
        <ol className="mt-3 space-y-3 rounded-2xl bg-surface2 p-4">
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
  className: "h-[18px] w-[18px] shrink-0 text-accent-ink",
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
