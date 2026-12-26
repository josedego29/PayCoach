"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { IconPlus, IconStar } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, FixedBar } from "@/components/Section";
import { TechniqueChips } from "@/components/technique";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { firstName, weekdaysLabel } from "@/components/dates";
import { assignFavorite, getClientSummary, listFavorites } from "@/lib/services";

export function Favorites() {
  const clienteId = useSearchParams().get("cliente");
  const router = useRouter();
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  const client = clienteId ? getClientSummary(trainerId, clienteId)?.client ?? null : null;
  const favs = listFavorites(trainerId);
  const backHref = client ? `/t/cliente/?id=${client.id}` : "/t/rutinas/";

  return (
    <>
      <BackHeader href={backHref} label={client?.name ?? "Rutinas"} />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Rutinas favoritas</h1>
      <p className="mt-1 text-sm leading-5 text-muted">Reutilizá un plan que ya armaste en vez de empezar de cero.</p>
      <div className="mt-4 flex flex-col gap-3">
        {favs.length === 0 && <EmptyNote>Todavía no tenés favoritas. Creá un plan en Rutinas o marcá una rutina con la estrella.</EmptyNote>}
        {favs.map((f) => (
          <Card key={f.id} className="!rounded-3xl !p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{f.name}</p>
                <p className="text-[13px] text-muted">
                  {f.weekdays.length > 0 ? `${weekdaysLabel(f.weekdays)} · ` : ""}
                  {f.exercises.length} ejercicios{f.durationMin ? ` · ${f.durationMin} min` : ""}
                </p>
              </div>
              <IconStar className="h-5 w-5 shrink-0 fill-warn text-warn" />
            </div>
            <TechniqueChips exercises={f.exercises} className="mt-2" />
            <div className="mt-2.5 flex gap-2">
              {client && (
                <Button
                  size="sm"
                  className="flex-[1.6]"
                  onClick={() => {
                    if (tryAction(() => assignFavorite(trainerId, f.id, client.id), `Rutina asignada a ${firstName(client.name)}`)) {
                      router.push(`/t/cliente/?id=${client.id}`);
                    }
                  }}
                >
                  Asignar a {firstName(client.name)}
                </Button>
              )}
              <Link
                prefetch={false}
                href={`/t/rutina/?favorita=${f.id}`}
                className="flex h-11 flex-1 items-center justify-center rounded-xl border-[1.5px] border-line2 text-sm font-semibold"
              >
                Editar
              </Link>
            </div>
          </Card>
        ))}
      </div>
      <div className="h-24" />
      <FixedBar>
        <Button href={client ? `/t/rutina/?cliente=${client.id}` : "/t/rutina/"} variant="outline" full className="!border-accent !text-accent-ink">
          <IconPlus className="h-5 w-5" /> Crear rutina nueva
        </Button>
      </FixedBar>
    </>
  );
}
