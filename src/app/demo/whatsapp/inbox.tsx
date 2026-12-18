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
    <>
      <DemoBar />
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-6">
        <h1 className="text-2xl font-bold">WhatsApp simulado</h1>
        <Link prefetch={false} href="/t/" className="text-sm font-semibold text-teal-800 underline">
          Volver al panel
        </Link>
        <p className="mt-1 text-sm text-slate-700">
          {outbox.length} {outbox.length === 1 ? "mensaje" : "mensajes"} · costo estimado{" "}
          <strong>{usd.format(cost)}</strong> ({usd.format(WHATSAPP_COST_USD)} por mensaje)
        </p>
        <div className="mt-4 overflow-hidden rounded-[2rem] border-4 border-slate-800 bg-[#e5ddd5] shadow-lg">
          <div className="bg-teal-800 px-4 py-3 text-sm font-semibold text-white">Bandeja de salida</div>
          <ul className="max-h-[70vh] space-y-3 overflow-y-auto p-3">
            {outbox.length === 0 && <li className="p-4 text-center text-sm text-slate-600">Todavía no se mandó ningún mensaje.</li>}
            {outbox.map((m) => (
              <li key={m.id} className="rounded-lg rounded-tr-none bg-[#dcf8c6] p-3 text-sm shadow-sm">
                <p className="text-xs font-semibold text-slate-700">Para: {m.to}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-slate-900">{m.body}</p>
                <p className="mt-1 text-right text-[11px] text-slate-600">
                  {formatDate(m.sentOn)} · {m.automatic ? "Automático" : "Manual"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </>
  );
}
