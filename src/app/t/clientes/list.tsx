"use client";

import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { IconPlus } from "@/components/icons";
import { useRequiredTrainer } from "@/components/useDemo";
import { METHOD_LABEL } from "@/lib/format";
import { listClients } from "@/lib/services";

export function ClientList() {
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const clients = listClients(trainer.id);
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Clientes ({clients.length})</h1>
        <Link
          prefetch={false}
          href="/t/clientes/nuevo/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90"
        >
          <IconPlus className="h-4 w-4" />
          Nuevo cliente
        </Link>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {clients.map(({ client, plan, status }) => (
          <li key={client.id}>
            <Link
              prefetch={false}
              href={`/t/cliente/?id=${client.id}`}
              className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-white/5"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{client.name}</span>
                <span className="block truncate text-xs text-muted">
                  {plan.name} · {METHOD_LABEL[client.preferredMethod]}
                </span>
              </span>
              <StatusBadge status={status} />
            </Link>
          </li>
        ))}
        {clients.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Todavía no tenés clientes.</li>}
      </ul>
    </div>
  );
}
