"use client";

import { useState, type ReactNode } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { firstName } from "@/components/dates";
import { IconBook, IconChevron, IconEdit, IconPlay, IconPlus, IconTrash } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { Sheet } from "@/components/Sheet";
import { TechniqueChips } from "@/components/technique";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import type { ExerciseVideo, RoutineExerciseInput } from "@/lib/domain/types";
import { assignFavorite, getLibraryExercise, listClients } from "@/lib/services";
import { ActionRow, ExerciseCard, ExerciseList, ROUTINE_CARD, Steps, type RoutineAction } from "./card";

export type CoachExercise = RoutineExerciseInput & { name: string; instructions: string[]; video: ExerciseVideo | null };

/** Resuelve nombre, pasos y video de los ejercicios de una plantilla. */
export function resolveExercises(trainerId: string, list: RoutineExerciseInput[]): CoachExercise[] {
  return list.map((e) => {
    const ex = getLibraryExercise(trainerId, e.exerciseId);
    return { ...e, name: ex?.nameEs ?? "Ejercicio", instructions: ex?.instructions ?? [], video: ex?.video ?? null };
  });
}

/** Ejercicio como lo ve el cliente, sin registro de peso ni temporizador. */
function ExerciseView({ ex, number, chip }: { ex: CoachExercise; number: string; chip: string | null }) {
  const [panel, setPanel] = useState<"pasos" | "video" | null>(null);
  const toggle = (p: "pasos" | "video") => setPanel((cur) => (cur === p ? null : p));
  const icon = "h-5 w-5 text-accent-ink";
  const actions: RoutineAction[] = [
    { label: "Cómo hacerlo", icon: <IconBook className={icon} />, expanded: panel === "pasos", onClick: () => toggle("pasos") },
  ];
  if (ex.video) {
    actions.push({
      label: "Video",
      ariaLabel: `Ver video de ${ex.name}`,
      icon: <IconPlay className={icon} />,
      expanded: panel === "video",
      onClick: () => toggle("video"),
    });
  }
  return (
    <ExerciseCard number={number} name={ex.name} line={ex} chip={chip} note={ex.note}>
      <ActionRow actions={actions} />
      {panel === "pasos" && <Steps steps={ex.instructions} />}
      {panel === "video" && ex.video && (
        <div className="mt-3">
          <YouTubeEmbed video={ex.video} exerciseName={ex.name} startOnMount />
        </div>
      )}
    </ExerciseCard>
  );
}

/** Rutina del coach: tarjeta con encabezado desplegable y acciones; los ejercicios van debajo. */
export function CoachRoutine({
  name,
  meta,
  exercises,
  corner,
  editHref,
  assign,
  confirmText,
  onDelete,
}: {
  name: string;
  meta: string;
  exercises: CoachExercise[];
  corner?: ReactNode;
  editHref: string;
  assign?: { label: string; onClick: () => void };
  confirmText: string;
  /** Devuelve true si se borró. */
  onDelete: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const actions: RoutineAction[] = [{ label: "Editar", icon: <IconEdit className="h-5 w-5 text-accent-ink" />, href: editHref }];
  if (assign) actions.push({ label: assign.label, icon: <IconPlus className="h-5 w-5 text-accent-ink" />, onClick: assign.onClick });
  actions.push({ label: "Borrar", ariaLabel: `Borrar ${name}`, icon: <IconTrash className="h-5 w-5" />, danger: true, onClick: () => setConfirming(true) });

  return (
    <section>
      <div className={`${ROUTINE_CARD} px-4 py-2`}>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 font-display text-[22px] font-semibold leading-7">
              <span className="min-w-0 truncate">{name}</span>
              {corner}
            </span>
            <span className="block text-sm text-muted">{meta}</span>
          </span>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface2">
            <IconChevron className={`h-5 w-5 transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />
          </span>
        </button>
        <TechniqueChips exercises={exercises} className="mb-1" />
        {confirming ? (
          <div className="mt-2 border-t border-line py-2">
            <p className="text-sm">{confirmText}</p>
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="danger"
                className="flex-1"
                onClick={() => {
                  if (onDelete()) setConfirming(false);
                }}
              >
                Sí, borrar
              </Button>
            </div>
          </div>
        ) : (
          <ActionRow actions={actions} className="mt-2 border-t border-line pt-2" />
        )}
      </div>
      {open && (
        <ExerciseList
          exercises={exercises}
          className="mt-3"
          render={(ex, index, number, chip) => <ExerciseView key={`${ex.exerciseId}-${index}`} ex={ex} number={number} chip={chip} />}
        />
      )}
    </section>
  );
}

/** Hoja para elegir a qué cliente asignar una favorita. */
export function AssignSheet({ trainerId, favorite, onClose }: { trainerId: string; favorite: { id: string; name: string }; onClose: () => void }) {
  return (
    <Sheet title={`Asignar "${favorite.name}"`} onClose={onClose}>
      <ul className="flex flex-col gap-2">
        {listClients(trainerId, "todos").map(({ client }) => (
          <li key={client.id}>
            <button
              type="button"
              onClick={() => {
                if (tryAction(() => assignFavorite(trainerId, favorite.id, client.id), `Rutina asignada a ${firstName(client.name)}`)) onClose();
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 text-left"
            >
              <Avatar name={client.name} size={36} />
              <span className="min-w-0 truncate text-[15px] font-semibold">{client.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
