"use client";

import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { firstName, weekdaysLabel } from "@/components/dates";
import { IconEdit, IconPlus, IconTrash } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { ScreenTitle } from "@/components/ScreenTitle";
import { EmptyNote } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import { TechniqueChips } from "@/components/technique";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { FavoriteRoutine } from "@/lib/domain/types";
import { assignFavorite, deleteFavorite, listClients, listFavorites } from "@/lib/services";

export function Plans() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const plans = listFavorites(trainerId);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<FavoriteRoutine | null>(null);

  return (
    <>
      <ScreenTitle title="Rutinas" subtitle="Tus planes de entrenamiento" />
      <Button href="/t/rutina/" full className="mt-4">
        <IconPlus className="h-5 w-5" /> Crear plan nuevo
      </Button>

      <div className="mt-4 flex flex-col gap-3">
        {plans.length === 0 && <EmptyNote>Todavía no tenés planes. Creá el primero y asignalo a tus clientes.</EmptyNote>}
        {plans.map((f) => (
          <Card key={f.id} className="!rounded-3xl !p-4">
            <p className="truncate font-display text-lg font-semibold">{f.name}</p>
            <p className="text-[13px] text-muted">
              {f.weekdays.length > 0 ? `${weekdaysLabel(f.weekdays)} · ` : ""}
              {f.exercises.length} {f.exercises.length === 1 ? "ejercicio" : "ejercicios"}
              {f.durationMin ? ` · ${f.durationMin} min` : ""}
            </p>
            <TechniqueChips exercises={f.exercises} className="mt-2" />
            {confirmId === f.id ? (
              <div className="mt-3">
                <p className="text-sm">¿Borrar &quot;{f.name}&quot;? Las rutinas ya asignadas se quedan.</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirmId(null)}>
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    className="flex-1"
                    onClick={() => {
                      if (tryAction(() => deleteFavorite(trainerId, f.id), "Plan borrado")) setConfirmId(null);
                    }}
                  >
                    Sí, borrar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" className="flex-1" onClick={() => setAssigning(f)}>
                  Asignar a…
                </Button>
                <Button href={`/t/rutina/?favorita=${f.id}`} size="sm" variant="outline" className="!px-3">
                  <IconEdit className="h-4 w-4" /> Editar
                </Button>
                <button
                  type="button"
                  onClick={() => setConfirmId(f.id)}
                  aria-label={`Borrar ${f.name}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:text-neg"
                >
                  <IconTrash className="h-5 w-5" />
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Button href="/t/biblioteca/" variant="outline" full className="mt-4">
        Biblioteca de ejercicios
      </Button>

      {assigning && (
        <Sheet title={`Asignar "${assigning.name}"`} onClose={() => setAssigning(null)}>
          <ul className="flex flex-col gap-2">
            {listClients(trainerId, "todos").map(({ client }) => (
              <li key={client.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (tryAction(() => assignFavorite(trainerId, assigning.id, client.id), `Rutina asignada a ${firstName(client.name)}`)) {
                      setAssigning(null);
                    }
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
      )}
    </>
  );
}
