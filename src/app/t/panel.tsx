"use client";

import Link from "next/link";
import { useState } from "react";
import { AgendaRow } from "@/components/AgendaRow";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { MonthBars } from "@/components/charts/MonthBars";
import { DemoPill } from "@/components/DemoPill";
import { IconBell, IconCalendar, IconCheck, IconChevron } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SampleNote, SectionHeader } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton, useNow, useTrainerId } from "@/components/useDemo";
import { firstName, longDay, monthName, previousMonth } from "@/components/dates";
import type { MessageSuggestion } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import {
  chooseSuggestionTemplate,
  confirmSinpe,
  getBranding,
  getDashboard,
  getMembership,
  getTrainer,
  listMonthCollections,
  listSuggestionOptions,
  rejectSinpe,
  sendSuggestion,
  setTemplateHidden,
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
  const branding = getBranding(trainerId);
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

      <MembershipLine trainerId={trainerId} />

      <Link prefetch={false} href="/t/cobros/" className="mt-3 block rounded-3xl bg-hero p-5 text-hero-ink shadow-card">
        <span className="flex items-center justify-between gap-2">
          <span className="text-[15px] font-medium opacity-80">Cobrado en {month}</span>
          <span className="flex items-center gap-2">
            {branding.logoDataUrl && (
              <span className="flex rounded-lg bg-white p-0.5">
                <ChartLogo src={branding.logoDataUrl} alt={`Logo de ${branding.businessName ?? trainer?.name ?? "tu negocio"}`} />
              </span>
            )}
            <IconChevron className="h-5 w-5 opacity-70" />
          </span>
        </span>
        <span className="mt-1 block font-display text-[44px] font-bold leading-[1.1] tracking-tight">{formatCRC(d.collectedCRC)}</span>
        {d.changePct !== null && (
          <span className="mt-1 block text-sm font-semibold text-accent">
            <span aria-hidden="true">{d.changePct >= 0 ? "↑" : "↓"} </span>
            {Math.abs(d.changePct)}% {d.changePct >= 0 ? "más" : "menos"} que en {prev}
          </span>
        )}
        <span className="mt-4 block">
          <MonthBars bars={listMonthCollections(trainerId, 6).map((m) => ({ month: m.month, value: m.totalCRC, text: formatCRC(m.totalCRC) }))} />
        </span>
        <span className="mt-2 block text-[13px] opacity-70">Ver cobros</span>
      </Link>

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
      <Button href="/t/agenda/" variant="outline" size="sm" full className="mt-2">
        <IconCalendar className="h-4 w-4" /> Ver agenda completa
      </Button>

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

function MembershipLine({ trainerId }: { trainerId: string }) {
  const m = getMembership(trainerId);
  if (m.status === "activa") return null;
  const text =
    m.status === "prueba" ? `Prueba gratis · ${m.trialDaysLeft === 1 ? "queda 1 día" : `quedan ${m.trialDaysLeft} días`}` : "Tu membresía venció · tocá para activarla";
  return (
    <Link prefetch={false} href="/t/ajustes/membresia/" className={`mt-2 flex min-h-11 items-center gap-1 text-[13px] font-semibold ${m.status === "vencida" ? "text-neg" : "text-accent-ink"}`}>
      {text}
      <IconChevron className="h-4 w-4" />
    </Link>
  );
}

function SuggestionCard({ s, trainerId }: { s: MessageSuggestion; trainerId: string }) {
  const [choosing, setChoosing] = useState(false);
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
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setChoosing(true)} aria-haspopup="dialog">
              Otro mensaje
            </Button>
          </>
        )}
      </div>
      {choosing && <MessageSheet trainerId={trainerId} suggestion={s} onClose={() => setChoosing(false)} />}
    </Card>
  );
}

function MessageSheet({ trainerId, suggestion, onClose }: { trainerId: string; suggestion: MessageSuggestion; onClose: () => void }) {
  const options = listSuggestionOptions(trainerId, suggestion.id);
  return (
    <Sheet title={`Mensaje para ${firstName(suggestion.clientName)}`} onClose={onClose}>
      <p className="text-[13px] text-muted">Tocá uno para usarlo. Podés quitar los que no querés que vuelvan a salir.</p>
      <ul className="mt-3 flex flex-col gap-2.5">
        {options.map(({ template, text, hidden, selected }) => (
          <li key={template.id} className={`rounded-2xl border-[1.5px] ${selected ? "border-accent bg-accent/12" : "border-line bg-surface"}`}>
            <button
              type="button"
              aria-pressed={selected}
              disabled={hidden}
              onClick={() => {
                if (tryAction(() => chooseSuggestionTemplate(trainerId, suggestion.id, template.id))) onClose();
              }}
              className={`flex w-full items-start gap-2 px-3.5 pt-3 text-left text-sm leading-5 ${hidden ? "text-muted line-through" : ""}`}
            >
              <span className="min-w-0 flex-1">{text}</span>
              {selected && <IconCheck className="h-5 w-5 shrink-0 text-accent-ink" />}
            </button>
            <div className="flex items-center justify-between px-3.5">
              <span className="text-xs text-muted">{hidden ? "Fuera de la rotación" : selected ? "Elegido" : ""}</span>
              <button
                type="button"
                onClick={() => tryAction(() => setTemplateHidden(trainerId, template.id, !hidden))}
                className={`h-11 text-[13px] font-semibold ${hidden ? "text-accent-ink" : "text-muted"}`}
              >
                {hidden ? "Mostrar" : "Quitar de la rotación"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
