"use client";

import Link from "next/link";
import { FREE_TIER_CLIENT_LIMIT } from "@/lib/domain/types";
import { formatCRC, formatDate, formatMonth } from "@/lib/format";
import {
  confirmManualPayment,
  getDashboardSummary,
  listAwaitingConfirmation,
  listClients,
  listMonthTotals,
  listPending,
  listTodayAgenda,
  rejectManualPayment,
  sendReminderNow,
  today,
} from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { attempt } from "@/components/run-action";
import { InstallPrompt } from "@/components/InstallPrompt";
import { StatusBadge } from "@/components/StatusBadge";
import { useRequiredTrainer } from "@/components/useDemo";
import { IconArrowDown, IconArrowUp, IconPin, IconPlus } from "@/components/icons";
import { LineChart } from "@/components/charts/LineChart";
import { Ring } from "@/components/charts/Ring";
import { Sparkline } from "@/components/charts/Sparkline";
import { shortMonth } from "@/components/charts/labels";

const pct = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 1 });

const card = "rounded-2xl border border-line bg-surface";

export function Panel() {
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const month = today().slice(0, 7);
  const summary = getDashboardSummary(trainer.id);
  const totals = listMonthTotals(trainer.id, 6);
  const agenda = listTodayAgenda(trainer.id);
  const clients = listClients(trainer.id);
  const pending = listPending(trainer.id);
  const awaiting = listAwaitingConfirmation(trainer.id);
  const nameById = new Map(clients.map((c) => [c.client.id, c.client.name]));

  const change = summary.changePct;
  const up = change !== null && change >= 0;
  const monthsLabel = totals.map((t) => `${shortMonth(t.month)} ${formatCRC(t.totalCRC)}`).join(", ");

  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Hola, {trainer.name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm text-muted">
            {trainer.tier === "paid"
              ? "Plan pagado"
              : `Plan gratis · ${clients.length} de ${FREE_TIER_CLIENT_LIMIT} clientes`}
          </p>
        </div>
        <Link
          prefetch={false}
          href="/t/clientes/nuevo/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-accent hover:bg-white/5"
        >
          <IconPlus className="h-4 w-4" />
          Nuevo cliente
        </Link>
      </header>

      <section aria-label="Resumen del mes" className={`${card} overflow-hidden`}>
        <div className="p-5 pb-3">
          <p className="text-sm text-muted">Cobrado en {formatMonth(month)}</p>
          <div className="mt-1 flex flex-wrap items-end gap-x-3 gap-y-1">
            <p className="text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">{formatCRC(summary.monthTotalCRC)}</p>
            <p
              className={`mb-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold ${
                change === null ? "bg-white/5 text-muted" : up ? "bg-pos/15 text-pos" : "bg-neg/15 text-neg"
              }`}
            >
              {change === null ? (
                "—"
              ) : (
                <>
                  {up ? <IconArrowUp className="h-3.5 w-3.5" /> : <IconArrowDown className="h-3.5 w-3.5" />}
                  {up ? "+" : "−"}
                  {pct.format(Math.abs(change))} %
                </>
              )}
            </p>
          </div>
          <p className="mt-1 text-xs text-muted">
            {change === null ? "Sin mes anterior para comparar" : "vs. el mes anterior a la misma altura"}
          </p>
        </div>
        <Sparkline partialLast values={totals.map((t) => t.totalCRC)} label={`Cobrado por mes (el último es el mes en curso): ${monthsLabel}`} />
      </section>

      <section aria-labelledby="sec-agenda">
        <h2 id="sec-agenda" className="text-lg font-semibold">
          Agenda de hoy
        </h2>
        {agenda.length === 0 ? (
          <p className={`${card} mt-3 px-4 py-6 text-center text-sm text-muted`}>Hoy no tenés sesiones</p>
        ) : (
          <ol className="mt-3">
            {agenda.map((a, i) => {
              const now = a.timing === "now";
              const past = a.timing === "past";
              return (
                <li key={a.slot.id} className="flex gap-3" aria-current={now ? "time" : undefined}>
                  <div className="w-12 shrink-0 pt-3 text-right">
                    <p className={`text-sm font-semibold tabular-nums ${past ? "text-muted" : "text-ink"}`}>{a.slot.start}</p>
                  </div>
                  <div className="relative flex w-3 shrink-0 justify-center">
                    <span
                      aria-hidden="true"
                      className={`absolute w-px bg-edge/40 ${
                        agenda.length === 1
                          ? "hidden"
                          : i === 0
                            ? "bottom-0 top-[1.6rem]"
                            : i === agenda.length - 1
                              ? "top-0 h-[1.6rem]"
                              : "inset-y-0"
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      className={`relative z-10 mt-[1.1rem] h-3 w-3 rounded-full border-2 ${
                        now ? "border-accent bg-accent ring-4 ring-accent/20" : past ? "border-edge bg-bg" : "border-accent bg-bg"
                      }`}
                    />
                  </div>
                  <div
                    className={`mb-3 min-w-0 flex-1 rounded-2xl border p-3 ${
                      now ? "border-accent/50 bg-accent/10" : "border-line bg-surface"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        prefetch={false}
                        href={`/t/cliente/?id=${a.client.id}`}
                        className={`-my-2.5 inline-flex min-h-11 items-center truncate font-semibold hover:underline ${past ? "text-muted" : "text-ink"}`}
                      >
                        {a.client.name}
                      </Link>
                      {now && (
                        <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-bg">Ahora</span>
                      )}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                      <IconPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {a.slot.location} · {a.slot.start}–{a.end}
                      </span>
                    </p>
                    <div className="mt-2">
                      <StatusBadge status={a.status} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-label="Métricas" className="grid grid-cols-3 gap-3">
        <div className={`${card} flex flex-col items-center justify-between gap-2 p-3`}>
          <Ring pct={summary.collectionRatePct} size={76} label={`${summary.collectionRatePct} % de clientes al día`} />
          <p className="text-center text-xs text-muted">Clientes al día</p>
        </div>
        <div className={`${card} flex flex-col justify-between gap-2 p-3`}>
          <p className="text-3xl font-bold tabular-nums">{summary.activeClients}</p>
          <p className="text-xs text-muted">Clientes activos</p>
        </div>
        <div className={`${card} flex flex-col justify-between gap-2 p-3`}>
          <p className={`break-words text-lg font-bold tabular-nums leading-tight ${summary.overdueCRC > 0 ? "text-neg" : "text-ink"}`}>
            {formatCRC(summary.overdueCRC)}
          </p>
          <p className="text-xs text-muted">Monto vencido</p>
        </div>
      </section>

      <section aria-labelledby="sec-sinpe">
        <h2 id="sec-sinpe" className="text-lg font-semibold">
          SINPE por confirmar
        </h2>
        {awaiting.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No hay transferencias esperando confirmación.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {awaiting.map((p) => (
              <li key={p.id} className="rounded-2xl border border-warn/40 bg-warn/10 p-4">
                <p className="font-semibold">
                  {nameById.get(p.clientId) ?? "Cliente"} · {formatCRC(p.amountCRC)}
                </p>
                <p className="text-sm text-ink">Referencia: {p.reference}</p>
                <p className="mb-3 text-sm text-muted">Revisá que te haya llegado a tu SINPE antes de confirmar.</p>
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
          <p className="mt-2 text-sm text-muted">Todos tus clientes están al día.</p>
        ) : (
          <ul className="mt-3 space-y-3">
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
                <li key={p.client.id} className={`${card} p-4`}>
                  <div className="flex items-start justify-between gap-2">
                    <Link prefetch={false} href={`/t/cliente/?id=${p.client.id}`} className="-my-2 inline-flex min-h-11 items-center font-semibold text-accent underline-offset-2 hover:underline">
                      {p.client.name}
                    </Link>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="text-sm text-ink">
                    {detail} · <strong>{formatCRC(p.amountDueCRC)}</strong>
                  </p>
                  <p className="mb-3 text-xs text-muted">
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

      <section aria-labelledby="sec-trend" className={`${card} p-4`}>
        <h2 id="sec-trend" className="text-lg font-semibold">
          Últimos 6 meses
        </h2>
        <p className="mb-2 text-xs text-muted">Total cobrado por mes</p>
        <LineChart
          points={totals.map((t) => ({ label: shortMonth(t.month), value: t.totalCRC, text: formatCRC(t.totalCRC) }))}
          partialLast
          ariaLabel={`Cobrado por mes (el último es el mes en curso): ${monthsLabel}`}
        />
      </section>

      <InstallPrompt />
    </div>
  );
}
