"use client";

import Link from "next/link";
import { FREE_TIER_CLIENT_LIMIT } from "@/lib/domain/types";
import { formatCRC, formatDate, formatMonth, METHOD_LABEL } from "@/lib/format";
import {
  confirmManualPayment,
  listAwaitingConfirmation,
  listClients,
  listPending,
  monthTotal,
  rejectManualPayment,
  sendReminderNow,
  today,
} from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { attempt } from "@/components/run-action";
import { InstallPrompt } from "@/components/InstallPrompt";
import { StatusBadge } from "@/components/StatusBadge";
import { useRequiredTrainer } from "@/components/useDemo";

export function Panel() {
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const month = today().slice(0, 7);
  const total = monthTotal(trainer.id, month);
  const clients = listClients(trainer.id);
  const pending = listPending(trainer.id);
  const awaiting = listAwaitingConfirmation(trainer.id);
  const nameById = new Map(clients.map((c) => [c.client.id, c.client.name]));

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold">Hola, {trainer.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {trainer.tier === "paid"
            ? "Plan pagado"
            : `Plan gratis · ${clients.length} de ${FREE_TIER_CLIENT_LIMIT} clientes`}
        </p>
        <div className="mt-4 rounded-xl bg-teal-700 p-4 text-white">
          <p className="text-sm text-teal-100">Cobrado en {formatMonth(month)}</p>
          <p className="text-3xl font-bold">{formatCRC(total)}</p>
        </div>
      </header>

      <InstallPrompt />

      <section aria-labelledby="sec-sinpe">
        <h2 id="sec-sinpe" className="text-lg font-semibold">
          SINPE por confirmar
        </h2>
        {awaiting.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No hay transferencias esperando confirmación.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {awaiting.map((p) => (
              <li key={p.id} className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                <p className="font-semibold">
                  {nameById.get(p.clientId) ?? "Cliente"} · {formatCRC(p.amountCRC)}
                </p>
                <p className="text-sm text-slate-700">Referencia: {p.reference}</p>
                <p className="mb-3 text-sm text-slate-600">Revisá que te haya llegado a tu SINPE antes de confirmar.</p>
                <div className="flex flex-wrap items-start gap-2">
                  <ActionButton
                    run={() => attempt(() => confirmManualPayment(trainer.id, p.id), `Pago confirmado: ${formatCRC(p.amountCRC)} de ${nameById.get(p.clientId) ?? "cliente"}`)}
                    label="Confirmar"
                  />
                  <ActionButton
                    run={() => attempt(() => rejectManualPayment(trainer.id, p.id), "Marcado como no recibido")}
                    label="No me llegó"
                    variant="danger"
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sec-pend">
        <h2 id="sec-pend" className="text-lg font-semibold">
          Pendientes ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Todos tus clientes están al día.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {pending.map((p) => {
              const d = p.daysOverdue;
              const detail =
                d === null
                  ? "Paquete de sesiones"
                  : d > 0
                    ? `${d} ${d === 1 ? "día" : "días"} de atraso`
                    : d === 0
                      ? "Vence hoy"
                      : `Vence en ${-d} ${-d === 1 ? "día" : "días"}`;
              return (
                <li key={p.client.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <Link prefetch={false} href={`/t/cliente/?id=${p.client.id}`} className="font-semibold text-teal-800 underline-offset-2 hover:underline">
                      {p.client.name}
                    </Link>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="text-sm text-slate-700">
                    {detail} · <strong>{formatCRC(p.amountDueCRC)}</strong>
                  </p>
                  <p className="mb-3 text-xs text-slate-500">
                    {p.lastReminder
                      ? `Último recordatorio: ${formatDate(p.lastReminder.sentOn)}${p.lastReminder.automatic ? " (automático)" : ""}`
                      : "Sin recordatorios todavía"}
                  </p>
                  <ActionButton
                    run={() => attempt(() => sendReminderNow(trainer.id, p.client.id), `Recordatorio enviado a ${p.client.name}`)}
                    label="Enviar recordatorio"
                    variant="secondary"
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="sec-clients">
        <div className="flex items-center justify-between">
          <h2 id="sec-clients" className="text-lg font-semibold">
            Clientes ({clients.length})
          </h2>
          <Link prefetch={false} href="/t/clientes/nuevo/" className="text-sm font-semibold text-teal-800 hover:underline">
            + Nuevo cliente
          </Link>
        </div>
        <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {clients.map(({ client, plan, status }) => (
            <li key={client.id}>
              <Link prefetch={false} href={`/t/cliente/?id=${client.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <span>
                  <span className="block font-medium">{client.name}</span>
                  <span className="block text-xs text-slate-600">
                    {plan.name} · {METHOD_LABEL[client.preferredMethod]}
                  </span>
                </span>
                <StatusBadge status={status} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
