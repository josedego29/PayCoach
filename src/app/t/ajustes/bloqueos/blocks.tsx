"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { BlockDaysSheet } from "@/components/BlockDaysSheet";
import { Button } from "@/components/Button";
import { longDay } from "@/components/dates";
import { IconLock, IconPlus } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { listBlockedDays, today, unblockDay } from "@/lib/services";

export function Blocks() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const days = listBlockedDays(trainerId, today());

  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Días bloqueados</h1>
      <p className="mt-1 text-sm leading-5 text-muted">Esos días tus clientes no ven espacios para agendar ni reagendar.</p>
      <Button full className="mt-4" onClick={() => setAdding(true)}>
        <IconPlus className="h-5 w-5" /> Bloquear días
      </Button>
      <div className="mt-4">
        {days.length === 0 && <EmptyNote>No tenés días bloqueados.</EmptyNote>}
        <ul>
          {days.map((b) => (
            <li key={b.id} className="flex min-h-16 items-center gap-3 border-b border-line py-2">
              <IconLock className="h-5 w-5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{longDay(b.date)}</span>
                <span className="block text-[13px] text-muted">{b.reason ?? "Sin motivo"}</span>
              </span>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Desbloquear ${longDay(b.date).toLowerCase()}`}
                onClick={() => tryAction(() => unblockDay(trainerId, b.id), "Día desbloqueado")}
              >
                Desbloquear
              </Button>
            </li>
          ))}
        </ul>
      </div>
      {adding && (
        <BlockDaysSheet trainerId={trainerId} initialDate={today()} onClose={() => setAdding(false)} onGoTo={(d) => router.push(`/t/agenda/?dia=${d}`)} />
      )}
    </>
  );
}
