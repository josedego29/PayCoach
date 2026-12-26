"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { weekdaysLabel } from "@/components/dates";
import { IconPlus } from "@/components/icons";
import { AssignSheet, CoachRoutine, resolveExercises } from "@/components/routine/coach";
import { tryAction } from "@/components/run-action";
import { ScreenTitle } from "@/components/ScreenTitle";
import { EmptyNote } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { FavoriteRoutine } from "@/lib/domain/types";
import { deleteFavorite, listFavorites } from "@/lib/services";

export function Plans() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const plans = listFavorites(trainerId);
  const [assigning, setAssigning] = useState<FavoriteRoutine | null>(null);

  return (
    <>
      <ScreenTitle title="Rutinas" subtitle="Tus planes de entrenamiento" />
      <Button href="/t/rutina/" full className="mt-4">
        <IconPlus className="h-5 w-5" /> Crear plan nuevo
      </Button>

      <div className="mt-4 flex flex-col gap-4">
        {plans.length === 0 && <EmptyNote>Todavía no tenés planes. Creá el primero y asignalo a tus clientes.</EmptyNote>}
        {plans.map((f) => (
          <CoachRoutine
            key={f.id}
            name={f.name}
            meta={`${f.weekdays.length > 0 ? `${weekdaysLabel(f.weekdays)} · ` : ""}${f.exercises.length} ${f.exercises.length === 1 ? "ejercicio" : "ejercicios"}${f.durationMin ? ` · ${f.durationMin} min` : ""}`}
            exercises={resolveExercises(trainerId, f.exercises)}
            editHref={`/t/rutina/?favorita=${f.id}`}
            assign={{ label: "Asignar", onClick: () => setAssigning(f) }}
            confirmText={`¿Borrar "${f.name}"? Las rutinas ya asignadas se quedan.`}
            onDelete={() => tryAction(() => deleteFavorite(trainerId, f.id), "Plan borrado")}
          />
        ))}
      </div>

      <Button href="/t/biblioteca/" variant="outline" full className="mt-4">
        Biblioteca de ejercicios
      </Button>

      {assigning && <AssignSheet trainerId={trainerId} favorite={assigning} onClose={() => setAssigning(null)} />}
    </>
  );
}
