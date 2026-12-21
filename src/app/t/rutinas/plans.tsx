"use client";

import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { firstName, weekdaysLabel } from "@/components/dates";
import { IconEdit, IconPlus, IconTrash } from "@/components/icons";
import { ProBadge, ProLock } from "@/components/Pro";
import { tryAction } from "@/components/run-action";
import { ScreenTitle } from "@/components/ScreenTitle";
import { EmptyNote } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { FREE_FAVORITES_LIMIT, type FavoriteRoutine } from "@/lib/domain/types";
import { assignFavorite, deleteFavorite, isPro, listClients, listFavorites } from "@/lib/services";

export function Plans() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const plans = listFavorites(trainerId);
  const pro = isPro(trainerId);
  const atLimit = !pro && plans.length >= FREE_FAVORITES_LIMIT;
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<FavoriteRoutine | null>(null);

  return (
    <>
      <ScreenTitle title="Rutinas" subtitle="Tus planes de entrenamiento" />
      <p className="mt-1 text-[13px] font-semibold text-accent-ink">
        {pro ? `${plans.length} ${plans.length === 1 ? "plan" : "planes"} · ilimitados con PRO` : `${plans.length} de ${FREE_FAVORITES_LIMIT} en Free`}
      </p>

      {atLimit ? (
        <ProLock feature="rutinas_ilimitadas" className="mt-3">
          Ya usaste tus {FREE_FAVORITES_LIMIT} planes de Free. Borrá uno o pasate a PRO.
        </ProLock>
      ) : null}
      {atLimit ? (
        <Button variant="outline" full disabled className="mt-3 !text-muted disabled:!opacity-100">
          <IconPlus className="h-5 w-5" /> Crear plan nuevo <ProBadge />
        </Button>
      ) : (
        <Button href="/t/rutina/" full className="mt-3">
          <IconPlus className="h-5 w-5" /> Crear plan nuevo
        </Button>
      )}

      <div className="mt-4 flex flex-col gap-3">
        {plans.length === 0 && <EmptyNote>Todavía no tenés planes. Creá el primero y asignalo a tus clientes.</EmptyNote>}
        {plans.map((f) => (
          <Card key={f.id} className="!p-3.5">
            <p className="truncate text-base font-semibold">{f.name}</p>
            <p className="text-[13px] text-muted">
              {f.weekdays.length > 0 ? `${weekdaysLabel(f.weekdays)} · ` : ""}
              {f.exercises.length} {f.exercises.length === 1 ? "ejercicio" : "ejercicios"}
              {f.durationMin ? ` · ${f.durationMin} min` : ""}
            </p>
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
              <>
                <Button size="sm" full className="mt-3" onClick={() => setAssigning(f)}>
                  Asignar a…
                </Button>
                <div className="mt-2 flex gap-2">
                  <Button href={`/t/rutina/?favorita=${f.id}`} size="sm" variant="outline" className="flex-1">
                    <IconEdit className="h-4 w-4" /> Editar
                  </Button>
                  <Button size="sm" variant="danger" className="flex-1" onClick={() => setConfirmId(f.id)}>
                    <IconTrash className="h-4 w-4" /> Borrar
                  </Button>
                </div>
              </>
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
