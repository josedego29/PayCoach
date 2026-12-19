"use client";

import Link from "next/link";
import { DemoBar } from "@/components/DemoBar";
import { InstallPrompt } from "@/components/InstallPrompt";
import { IconChevron, IconDumbbell, IconPanel } from "@/components/icons";
import { BASE_PATH } from "@/lib/format";

const roleCard =
  "group flex min-h-36 items-center gap-4 rounded-3xl border border-line bg-surface p-5 transition hover:border-accent/40 hover:bg-surface2";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-end">
        <DemoBar />
      </div>

      <div className="mt-6 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${BASE_PATH}/icons/icon-192.png`} alt="" width={48} height={48} className="rounded-2xl" />
        <h1 className="text-3xl font-bold tracking-tight">PayCoach</h1>
      </div>
      <p className="mt-5 text-xl font-medium leading-snug text-ink">
        Cobrá a tus clientes sin perseguirlos: tarjeta, SINPE Móvil y recordatorios por WhatsApp.
      </p>

      <div className="mt-8 space-y-4">
        <Link prefetch={false} href="/coach/" className={roleCard}>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <IconPanel className="h-7 w-7" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-semibold">Soy coach</span>
            <span className="mt-0.5 block text-sm text-muted">Cobros, agenda y pendientes de tus clientes.</span>
          </span>
          <IconChevron className="h-5 w-5 shrink-0 text-muted group-hover:text-accent" />
        </Link>
        <Link prefetch={false} href="/cliente/" className={roleCard}>
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal/15 text-teal">
            <IconDumbbell className="h-7 w-7" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-semibold">Soy cliente</span>
            <span className="mt-0.5 block text-sm text-muted">Tu próximo pago, tus rutinas y tus medidas.</span>
          </span>
          <IconChevron className="h-5 w-5 shrink-0 text-muted group-hover:text-accent" />
        </Link>
      </div>

      <p role="note" className="mt-8 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm font-medium text-warn">
        Demo — datos simulados, se guardan solo en este teléfono.
      </p>

      <InstallPrompt className="mt-4" />
    </main>
  );
}
