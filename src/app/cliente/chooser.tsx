"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { Skeleton, useDemo } from "@/components/useDemo";
import { clientLinkHref } from "@/lib/format";
import { listDemoClients, setActiveClientToken } from "@/lib/services";

export function ClientChooser() {
  const router = useRouter();
  const { mounted } = useDemo();
  if (!mounted) return <Skeleton />;
  const clients = listDemoClients();

  function enter(token: string) {
    setActiveClientToken(token);
    router.push(clientLinkHref(token));
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
        ← Volver
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Elegí un cliente de ejemplo</h1>
      <p className="mt-1 text-sm text-muted">Mirá la app como la ve cada uno, según su estado de pago.</p>
      <ul className="mt-5 space-y-3">
        {clients.map((c) => (
          <li key={c.accessToken}>
            <button
              type="button"
              onClick={() => enter(c.accessToken)}
              className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left hover:border-accent/40 hover:bg-surface2"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{c.clientName}</span>
                <span className="block truncate text-xs text-muted">Entrenador: {c.trainerName}</span>
              </span>
              <StatusBadge status={c.status} />
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
