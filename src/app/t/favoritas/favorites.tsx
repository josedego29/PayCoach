"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { IconPlus, IconStar } from "@/components/icons";
import { AssignSheet, CoachRoutine, resolveExercises } from "@/components/routine/coach";
import { tryAction } from "@/components/run-action";
import { EmptyNote, FixedBar } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { firstName, weekdaysLabel } from "@/components/dates";
import { assignFavorite, deleteFavorite, getClientSummary, listFavorites } from "@/lib/services";

export function Favorites() {
  const clienteId = useSearchParams().get("cliente");
  const router = useRouter();
  const { mounted, trainerId } = useTrainerId();
  const [assigning, setAssigning] = useState<{ id: string; name: string } | null>(null);
  if (!mounted || !trainerId) return <Skeleton />;
  const client = clienteId ? getClientSummary(trainerId, clienteId)?.client ?? null : null;
  const favs = listFavorites(trainerId);
  const backHref = client ? `/t/cliente/?id=${client.id}` : "/t/rutinas/";

  return (
    <>
      <BackHeader href={backHref} label={client?.name ?? "Rutinas"} />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Rutinas favoritas</h1>
      <p className="mt-1 text-sm leading-5 text-muted">Reutilizá un plan que ya armaste en vez de empezar de cero.</p>
      <div className="mt-4 flex flex-col gap-4">
        {favs.length === 0 && <EmptyNote>Todavía no tenés favoritas. Creá un plan en Rutinas o marcá una rutina con la estrella.</EmptyNote>}
        {favs.map((f) => (
          <CoachRoutine
            key={f.id}
            name={f.name}
            corner={<IconStar className="h-5 w-5 shrink-0 fill-warn text-warn" />}
            meta={`${f.weekdays.length > 0 ? `${weekdaysLabel(f.weekdays)} · ` : ""}${f.exercises.length} ${f.exercises.length === 1 ? "ejercicio" : "ejercicios"}${f.durationMin ? ` · ${f.durationMin} min` : ""}`}
            exercises={resolveExercises(trainerId, f.exercises)}
            editHref={`/t/rutina/?favorita=${f.id}`}
            assign={
              client
                ? {
                    label: `Asignar a ${firstName(client.name)}`,
                    onClick: () => {
                      if (tryAction(() => assignFavorite(trainerId, f.id, client.id), `Rutina asignada a ${firstName(client.name)}`)) {
                        router.push(`/t/cliente/?id=${client.id}`);
                      }
                    },
                  }
                : { label: "Asignar", onClick: () => setAssigning(f) }
            }
            confirmText={`¿Borrar "${f.name}"? Las rutinas ya asignadas se quedan.`}
            onDelete={() => tryAction(() => deleteFavorite(trainerId, f.id), "Plan borrado")}
          />
        ))}
      </div>
      {assigning && <AssignSheet trainerId={trainerId} favorite={assigning} onClose={() => setAssigning(null)} />}
      <div className="h-24" />
      <FixedBar>
        <Button href={client ? `/t/rutina/?cliente=${client.id}` : "/t/rutina/"} variant="outline" full className="!border-accent !text-accent-ink">
          <IconPlus className="h-5 w-5" /> Crear rutina nueva
        </Button>
      </FixedBar>
    </>
  );
}
