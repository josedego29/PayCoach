"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { FilterChip } from "@/components/FilterChip";
import { IconChevron, IconPlus } from "@/components/icons";
import { EmptyNote, SampleNote } from "@/components/Section";
import { ScreenTitle } from "@/components/ScreenTitle";
import { pillKindFor, StatusPill } from "@/components/StatusPill";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { countClients, listClients, type ClientFilter } from "@/lib/services";

const FILTERS: { key: ClientFilter; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "al_dia", label: "Al día" },
  { key: "pendiente", label: "Pendiente" },
  { key: "vencido", label: "Vencido" },
];

export function ClientList() {
  const { mounted, trainerId } = useTrainerId();
  const [filter, setFilter] = useState<ClientFilter>("todos");
  if (!mounted || !trainerId) return <Skeleton />;
  const counts = countClients(trainerId);
  const rows = listClients(trainerId, filter);
  return (
    <>
      <ScreenTitle title="Clientes" subtitle={`${counts.todos} clientes · ${counts.al_dia} al día`} />
      <div className="-mx-5 mt-4 flex gap-1.5 overflow-x-auto px-5 pb-1">
        {FILTERS.map((f) => (
          <FilterChip key={f.key} label={f.label} count={counts[f.key]} selected={filter === f.key} onClick={() => setFilter(f.key)} />
        ))}
      </div>
      <div className="mt-3">
        <Button href="/t/clientes/nuevo/" variant="outline" size="sm" full>
          <IconPlus className="h-4 w-4" /> Nuevo cliente
        </Button>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {rows.length === 0 && <EmptyNote>No hay clientes con ese estado.</EmptyNote>}
        {rows.map((c) => (
          <Link
            key={c.client.id}
            prefetch={false}
            href={`/t/cliente/?id=${c.client.id}`}
            className="flex min-h-[76px] items-center gap-3 rounded-[18px] border border-line bg-surface px-3.5"
          >
            <Avatar name={c.client.name} />
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <span className="w-full truncate text-base font-semibold leading-[22px]">{c.client.name}</span>
              <StatusPill kind={pillKindFor(c.status, c.pkg?.state === "pendiente_sinpe")} />
            </div>
            <div className="shrink-0 text-right">
              <p className="font-display text-base font-semibold leading-5">
                {c.progress ? `${c.progress.attended} de ${c.progress.total}` : "—"}
              </p>
              <p className="text-xs leading-4 text-muted">sesiones</p>
            </div>
            <IconChevron className="h-5 w-5 shrink-0 text-muted" />
          </Link>
        ))}
      </div>
      <SampleNote />
    </>
  );
}
