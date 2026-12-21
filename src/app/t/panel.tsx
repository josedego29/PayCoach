"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DemoPill } from "@/components/DemoPill";
import { IconBell, IconCheck, IconClose } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SampleNote, SectionHeader } from "@/components/Section";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton, useNow, useTrainerId } from "@/components/useDemo";
import { durationLabel, firstName, longDay, monthName, previousMonth, sessionInstant, time12Parts } from "@/components/dates";
import type { AgendaEntry, MessageSuggestion } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import {
  confirmSinpe,
  getDashboard,
  getTrainer,
  markAttendance,
  nextSuggestionText,
  rejectSinpe,
  sendSuggestion,
  today,
} from "@/lib/services";

export function Panel() {
  const { mounted, trainerId } = useTrainerId();
  const now = useNow();
  if (!mounted || !trainerId || !now) return <Skeleton />;
  return <PanelBody trainerId={trainerId} nowMs={now.getTime()} />;
}

function PanelBody({ trainerId, nowMs }: { trainerId: string; nowMs: number }) {
  const d = getDashboard(trainerId);
  const trainer = getTrainer(trainerId);
  const month = monthName(d.month);
  const prev = monthName(previousMonth(d.month));

  return (
    <>
      <header className="flex min-h-14 items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm leading-[18px] text-muted">{longDay(today())}</p>
          <h1 className="truncate font-display text-[26px] font-semibold leading-8">Hola, {firstName(trainer?.name ?? "coach")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            prefetch={false}
            href="/t/notificaciones/"
            aria-label={d.hasNotifications ? "Notificaciones, hay nuevas" : "Notificaciones"}
            className="relative flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-line2 text-ink"
          >
            <IconBell className="h-[22px] w-[22px]" />
            {d.hasNotifications && <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-neg" />}
          </Link>
          <DemoPill />
        </div>
      </header>

      <section className="mt-5 rounded-3xl bg-accent p-5 text-on-accent">
        <p className="text-[15px] font-medium">Cobrado en {month}</p>
        <p className="mt-2 font-display text-[44px] font-bold leading-[1.1] tracking-tight">{formatCRC(d.collectedCRC)}</p>
        {d.changePct !== null && (
          <p className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-2xl bg-on-accent/10 px-3 text-sm font-semibold">
            <span aria-hidden="true">{d.changePct >= 0 ? "↑" : "↓"}</span>
            {Math.abs(d.changePct)}% {d.changePct >= 0 ? "más" : "menos"} que en {prev}
          </p>
        )}
      </section>

      <SectionHeader
        title="Agenda de hoy"
        right={<span className="text-[13px] text-muted">{d.agenda.length === 1 ? "1 sesión" : `${d.agenda.length} sesiones`}</span>}
      />
      {d.agenda.length === 0 ? (
        <EmptyNote>No tenés sesiones para hoy.</EmptyNote>
      ) : (
        <ol>
          {d.agenda.map((e, i) => (
            <AgendaRow key={e.session.id} entry={e} trainerId={trainerId} nowMs={nowMs} last={i === d.agenda.length - 1} />
          ))}
        </ol>
      )}

      <SectionHeader title="Mensajes para tus clientes" count={d.suggestions.filter((s) => !s.sent).length} />
      {d.suggestions.length === 0 ? (
        <EmptyNote>Hoy no hay mensajes sugeridos.</EmptyNote>
      ) : (
        <div className="flex flex-col gap-3">
          {d.suggestions.map((s) => (
            <SuggestionCard key={s.id} s={s} trainerId={trainerId} />
          ))}
        </div>
      )}

      <SectionHeader title="SINPE por confirmar" count={d.awaitingSinpe.length} />
      {d.awaitingSinpe.length === 0 ? (
        <EmptyNote>No hay pagos SINPE esperando confirmación.</EmptyNote>
      ) : (
        <div className="flex flex-col gap-2.5">
          {d.awaitingSinpe.map(({ payment, clientName }) => (
            <Card key={payment.id} className="!p-3.5">
              <div className="flex items-center gap-3">
                <Avatar name={clientName} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{clientName}</p>
                  <p className="text-[13px] text-muted">{formatCRC(payment.amountCRC)} · SINPE Móvil</p>
                </div>
                <Button size="sm" onClick={() => tryAction(() => confirmSinpe(trainerId, payment.id), `SINPE de ${clientName} confirmado`)}>
                  Confirmar
                </Button>
              </div>
              <div className="mt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => tryAction(() => rejectSinpe(trainerId, payment.id), "Marcaste que el SINPE no llegó")}
                  className="h-11 px-2 text-[13px] font-semibold text-muted underline-offset-2 hover:underline"
                >
                  No llegó
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SectionHeader title="Pendientes" count={d.pending.length} />
      {d.pending.length === 0 ? (
        <EmptyNote>Nadie tiene pagos pendientes. Todo al día.</EmptyNote>
      ) : (
        <div className="flex flex-col gap-2.5">
          {d.pending.map((c) => (
            <Card key={c.client.id} href={`/t/cliente/?id=${c.client.id}`} className="!p-3.5">
              <div className="flex items-center gap-3">
                <Avatar name={c.client.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{c.client.name}</p>
                  <p className={`truncate text-[13px] ${c.status === "vencido" ? "text-neg" : "text-warn"}`}>{c.statusDetail}</p>
                </div>
                <span className="font-display text-base font-semibold">{formatCRC(c.amountDueCRC)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
      <SampleNote />
    </>
  );
}

function untilLabel(entry: AgendaEntry, nowMs: number): string {
  const min = Math.ceil((sessionInstant(entry.session.date, entry.session.start).getTime() - nowMs) / 60000);
  return min > 0 ? `Siguiente · empieza en ${durationLabel(min)}` : "Siguiente";
}

function AgendaRow({ entry, trainerId, nowMs, last }: { entry: AgendaEntry; trainerId: string; nowMs: number; last: boolean }) {
  const { session, timing } = entry;
  const [editing, setEditing] = useState(false);
  const t = time12Parts(session.start);
  const marked = session.attendance !== "sin_marcar";
  const showButtons = entry.needsAttendance || (marked && editing);

  let tag: React.ReactNode = null;
  if (entry.needsAttendance) {
    tag = <span className="text-xs font-bold text-warn">{timing === "now" ? "Ahora · sin marcar" : "Sin marcar"}</span>;
  } else if (timing === "next") {
    tag = <span className="text-xs font-bold text-accent-ink">{untilLabel(entry, nowMs)}</span>;
  }

  function mark(a: "asistio" | "no_asistio" | "sin_marcar") {
    if (tryAction(() => markAttendance(trainerId, session.id, a))) setEditing(false);
  }

  return (
    <li className="flex items-stretch">
      <div className="w-[60px] flex-none pt-[15px] pr-1 text-right">
        <p className="font-display text-[15px] font-semibold leading-5">{t.time}</p>
        <p className="text-xs leading-4 text-muted">{t.ap}</p>
      </div>
      <div className="relative w-6 flex-none" aria-hidden="true">
        <div className={`absolute left-[11px] w-0.5 bg-line ${last ? "top-0 h-6" : "inset-y-0"}`} />
        <div
          className={`absolute left-[5px] top-6 h-3.5 w-3.5 rounded-full border-2 ${
            timing === "now" || timing === "next" ? "border-accent bg-accent" : "border-line2 bg-line2"
          }`}
        />
      </div>
      <div className="my-1.5 min-w-0 flex-1 rounded-2xl border border-line bg-surface p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{entry.clientName}</p>
            <p className="truncate text-[13px] text-muted">
              {session.focus} · {session.durationMin} min
            </p>
          </div>
          {marked && !showButtons ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`${session.attendance === "asistio" ? "Asistió" : "No asistió"}. Tocá para corregir`}
              className={`-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                session.attendance === "asistio" ? "text-accent-ink" : "text-neg"
              }`}
            >
              {session.attendance === "asistio" ? <IconCheck className="h-5 w-5" /> : <IconClose className="h-5 w-5" />}
            </button>
          ) : (
            tag
          )}
        </div>
        {showButtons && (
          <>
            <div className="mt-2.5 flex gap-2">
              <Button size="sm" className="flex-1" onClick={() => mark("asistio")}>
                <IconCheck className="h-4 w-4" /> Asistió
              </Button>
              <Button size="sm" variant="danger" className="flex-1" onClick={() => mark("no_asistio")}>
                <IconClose className="h-4 w-4" /> No asistió
              </Button>
            </div>
            {marked && (
              <div className="mt-1 flex justify-between">
                <button type="button" onClick={() => mark("sin_marcar")} className="h-11 text-[13px] font-semibold text-muted">
                  Deshacer marca
                </button>
                <button type="button" onClick={() => setEditing(false)} className="h-11 text-[13px] font-semibold text-muted">
                  Cancelar
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

function SuggestionCard({ s, trainerId }: { s: MessageSuggestion; trainerId: string }) {
  const sent = Boolean(s.sent);
  return (
    <Card className="!p-3.5">
      <div className="flex items-center gap-3">
        <Avatar name={s.clientName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{s.clientName}</p>
          <p className="text-[13px] leading-[18px] text-muted">{s.reason}</p>
        </div>
        <StatusPill kind={s.kind === "felicitacion" ? "al_dia" : "pendiente"} label={s.kind === "felicitacion" ? "Felicitación" : "Recordatorio"} />
      </div>
      <p className="mt-3 rounded-xl bg-bg px-3.5 py-3 text-sm leading-5">{s.sent?.text ?? s.text}</p>
      <div className="mt-3 flex gap-2.5">
        {sent ? (
          <Button size="sm" variant="outline" className="flex-1" disabled>
            <IconCheck className="h-4 w-4" /> Enviado
          </Button>
        ) : (
          <>
            <Button size="sm" className="flex-[1.3]" onClick={() => tryAction(() => sendSuggestion(trainerId, s.id), `Mensaje enviado a ${firstName(s.clientName)}`)}>
              Enviar mensaje
            </Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => tryAction(() => nextSuggestionText(trainerId, s.id))}>
              Otro mensaje
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}
