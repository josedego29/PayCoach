"use client";

import Link from "next/link";
import { DemoBar } from "@/components/DemoBar";
import { useDemo } from "@/components/useDemo";
import { formatDate, WHATSAPP_COST_USD } from "@/lib/format";
import { listOutbox } from "@/lib/services";

const usd = new Intl.NumberFormat("es-CR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function WhatsAppInbox() {
  const { mounted } = useDemo();
  const outbox = mounted ? listOutbox() : [];
  const cost = outbox.length * WHATSAPP_COST_USD;
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-3">
          <Link prefetch={false} href="/t/" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline">
            Volver al panel
          </Link>
          <DemoBar trainerSwitch />
        </div>
        <h1 className="mt-2 text-2xl font-bold">WhatsApp simulado</h1>
        <p className="mt-1 text-sm text-muted">
          {outbox.length} {outbox.length === 1 ? "mensaje" : "mensajes"} · costo estimado{" "}
          <strong>{usd.format(cost)}</strong> ({usd.format(WHATSAPP_COST_USD)} por mensaje)
        </p>
        <div className="mt-4 overflow-hidden rounded-[2rem] border-4 border-surface2 bg-[#0b141a]">
          <div className="bg-[#1f2c34] px-4 py-3 text-sm font-semibold text-ink">Bandeja de salida</div>
          <ul className="max-h-[70vh] space-y-3 overflow-y-auto p-3">
            {outbox.length === 0 && <li className="p-4 text-center text-sm text-muted">Todavía no se mandó ningún mensaje.</li>}
            {outbox.map((m) => (
              <li key={m.id} className="rounded-lg rounded-tr-none bg-[#005c4b] p-3 text-sm">
                <p className="text-xs font-semibold text-[#c7d6d0]">Para: {m.to}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-white">{m.body}</p>
                <p className="mt-1 text-right text-[11px] text-[#c7d6d0]">
                  {formatDate(m.sentOn)} · {m.automatic ? "Automático" : "Manual"}
                </p>
              </li>
            ))}
          </ul>
        </div>
    </main>
  );
}
