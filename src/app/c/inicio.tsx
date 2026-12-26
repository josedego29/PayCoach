"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AgendaEntry } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import {
  canRescheduleMySession,
  getActiveClientToken,
  getClientHome,
  getMyRecurringSlots,
  setActiveClientToken,
  toggleMessageLike,
  today as serviceToday,
  type ClientHome,
} from "@/lib/services";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { recurringSummary } from "@/components/dates";
import { FixedTag } from "@/components/FixedTag";
import { IconCalendar, IconCard, IconCheck, IconChevron, IconHeart, IconStar } from "@/components/icons";
import { Segments } from "@/components/Segments";
import { ScreenTitle } from "@/components/ScreenTitle";
import { StatusPill, pillKindFor } from "@/components/StatusPill";
import { Skeleton, useNow, useStore } from "@/components/useDemo";
import { CoachWhatsappButton } from "./_components/coach-whatsapp";
import { ExampleNote, InvalidLink } from "./_components/gate";
import { MoodMascot } from "./_components/MoodMascot";
import {
  closesLabel,
  crDateOf,
  diffDays,
  firstName,
  fmtTime,
  longDate,
  perWeekLabel,
  plural,
  relDayLabel,
  startMs,
} from "./dates";

export function Inicio() {
  const { mounted } = useStore();
  const now = useNow();
  const tokenParam = useSearchParams().get("token");

  useEffect(() => {
    if (!tokenParam) return;
    try {
      setActiveClientToken(tokenParam);
    } catch {
      /* token inválido: se muestra el estado de enlace no válido */
    }
  }, [tokenParam]);

  if (!mounted || !now) return <Skeleton />;
  const home = getClientHome(tokenParam ?? getActiveClientToken());
  if (!home) return <InvalidLink />;
  return <InicioBody home={home} now={now} />;
}

function InicioBody({ home, now }: { home: ClientHome; now: Date }) {
  const { client, coachName, summary, latestMessage, sessions, scheduleLabel, mood, nextPaymentDate, branding } = home;
  const { pkg, progress, status } = summary;
  const coachFirst = firstName(coachName);
  const today = serviceToday();
  const sinpePending = pkg?.state === "pendiente_sinpe";
  const expired = status === "vencido" || !pkg || !progress;
  const next = sessions.find((e) => e.timing === "now" || e.timing === "next");
  const fixed = getMyRecurringSlots(client.accessToken);

  return (
    <div className="space-y-3 pb-2">
      <ScreenTitle
        eyebrow={`Tu coach: ${coachFirst}${branding.businessName ? ` · ${branding.businessName}` : ""}`}
        title={`Hola, ${firstName(client.name)}`}
        subtitle={branding.welcome ?? undefined}
      />

      <Card href="/c/paquete/" className="flex items-center gap-2.5 p-3.5 shadow-[0_4px_14px_rgba(11,58,70,0.08)]">
        <IconCard className="h-6 w-6 shrink-0 text-accent-ink" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-5">
            {sinpePending
              ? "SINPE por confirmar"
              : status === "vencido" || !nextPaymentDate
                ? "Pagá para seguir"
                : `Próximo pago: ${longDate(nextPaymentDate)}`}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="whitespace-nowrap text-[13px] leading-[18px] text-muted">
              {pkg ? `${formatCRC(pkg.priceCRC)} · ${!sinpePending && client.preferredMethod === "card" && client.cardLast4 ? `Tarjeta •• ${client.cardLast4}` : "SINPE"}` : "Sin paquete"}
            </span>
            <StatusPill kind={status === "al_dia" && !sinpePending ? "pagado" : pillKindFor(status, sinpePending)} />
          </span>
        </span>
        <IconChevron className="h-5 w-5 shrink-0 text-muted" />
      </Card>

      {/* Tarjeta de meta sobre el color "hero": dentro de ella se redefinen los tonos para fondo oscuro. */}
      <div className="space-y-3 rounded-[20px] bg-hero p-[18px] text-hero-ink shadow-[0_10px_24px_rgba(11,58,70,0.18)] [--muted:#BFD8DD] [--track:rgba(255,255,255,0.2)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-muted">Tu meta</p>
            <p className="font-display text-[28px] font-semibold leading-8">{client.goal}</p>
            <p className="mt-1 text-[13px] text-muted">
              {pkg ? `Paquete de ${plural(pkg.sessions + pkg.extraSessions, "sesión", "sesiones")} · ${perWeekLabel(pkg.perWeek, true)}` : "Todavía no tenés un paquete"}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-white/10 p-1.5">
            <MoodMascot kind={mood.kind} />
          </span>
        </div>
        <p className="rounded-2xl rounded-tr-md bg-white/10 px-3.5 py-2.5 text-[15px] font-semibold leading-5">{mood.message}</p>
        {progress && (
          <>
            <Segments total={progress.total} filled={progress.attended} />
            <div className="flex items-center justify-between text-sm">
              <span className="font-display text-base font-semibold">
                {progress.attended} de {plural(progress.total, "sesión", "sesiones")}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#F6C766]">
                <IconStar className="h-4 w-4 fill-current" />
                Racha de {progress.streak}
              </span>
            </div>
          </>
        )}
      </div>

      {latestMessage && (
        <Card tone="surface2" className="flex items-center gap-3 p-3.5">
          <Avatar name={coachFirst} size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-[18px] text-muted">
              {coachFirst} · {messageDay(crDateOf(latestMessage.sentAt), today)}
            </p>
            <p className="text-[15px] font-bold leading-5">{latestMessage.text}</p>
          </div>
          <button
            type="button"
            aria-pressed={latestMessage.liked}
            aria-label={latestMessage.liked ? "Quitar corazón" : "Dar corazón"}
            onClick={() => toggleMessageLike(client.accessToken, latestMessage.id)}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line2 ${
              latestMessage.liked ? "bg-accent/15 text-accent-ink" : "text-accent-ink"
            }`}
          >
            <IconHeart className={`h-5 w-5 ${latestMessage.liked ? "fill-current" : ""}`} />
          </button>
        </Card>
      )}

      <section className="pt-5">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-[22px] font-semibold">Tus sesiones</h2>
          {scheduleLabel && fixed.length === 0 && <span className="text-[13px] text-muted">{scheduleLabel}</span>}
        </div>
        {fixed.length > 0 && (
          <p className="-mt-1 mb-2 text-sm leading-5">
            <strong>Tu horario fijo:</strong> {recurringSummary(fixed)} <span className="text-muted">(se agenda solo)</span>
          </p>
        )}
        {sessions.length > 0 ? (
          <ol className="relative">
            <span aria-hidden="true" className="absolute bottom-6 left-[71px] top-6 w-0.5 bg-line2" />
            {sessions.map((e) => (
              <SessionRow
                key={e.session.id}
                entry={e}
                today={today}
                now={now}
                highlighted={e === next}
                token={client.accessToken}
                coachFirst={coachFirst}
              />
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">Todavía no tenés sesiones agendadas.</p>
        )}
      </section>

      {expired ? (
        <Card href="/c/paquete/" tone="dashed" className="flex items-center gap-3 p-3.5">
          <IconCalendar className="h-6 w-6 shrink-0 text-accent-ink" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold leading-5">Renová tu paquete para agendar</span>
            <span className="block text-[13px] leading-[18px] text-muted">Así volvés a elegir tus espacios.</span>
          </span>
          <IconChevron className="h-5 w-5 shrink-0 text-muted" />
        </Card>
      ) : (
        progress.toBook > 0 && (
          <Card tone="dashed" className="flex items-center gap-3 p-3.5">
            <IconCalendar className="h-6 w-6 shrink-0 text-accent-ink" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold leading-5">Te falta agendar {plural(progress.toBook, "sesión", "sesiones")}</span>
              <span className="block text-[13px] leading-[18px] text-muted">Elegí un espacio libre de {coachFirst}</span>
            </span>
            <Button href="/c/agendar/" size="sm">
              Agendar
            </Button>
          </Card>
        )
      )}
      <ExampleNote />
    </div>
  );
}

function messageDay(date: string, today: string): string {
  const d = diffDays(today, date);
  if (d === 0) return "hoy";
  if (d === -1) return "ayer";
  return longDate(date);
}

function countdown(entry: AgendaEntry, today: string, now: Date): string {
  const { date, start } = entry.session;
  const days = diffDays(today, date);
  if (days >= 1) return days === 1 ? "empieza mañana" : `empieza en ${days} días`;
  const mins = Math.max(1, Math.round((startMs(date, start) - now.getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const text = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  return `empieza en ${text}`;
}

function SessionRow({
  entry,
  today,
  now,
  highlighted,
  token,
  coachFirst,
}: {
  entry: AgendaEntry;
  today: string;
  now: Date;
  highlighted: boolean;
  token: string;
  coachFirst: string;
}) {
  const [showReason, setShowReason] = useState(false);
  const { session } = entry;
  const movable = session.attendance === "sin_marcar" && (entry.timing === "next" || entry.timing === "later");
  const can = movable ? canRescheduleMySession(token, session.id) : null;
  const action = "-mb-2 mt-1 inline-flex min-h-11 items-center text-sm font-semibold !text-accent-ink"; // "!": la regla global de <a> hereda el color
  let state: React.ReactNode = null;
  if (entry.timing === "now") {
    state = <span className="font-semibold text-accent-ink">Ahora · termina {fmtTime(entry.end)}</span>;
  } else if (entry.timing === "next") {
    state = <span className="font-semibold text-accent-ink">Siguiente · {countdown(entry, today, now)}</span>;
  } else if (entry.timing === "past") {
    if (session.attendance === "asistio") {
      state = (
        <span className="inline-flex items-center gap-1.5 font-medium text-muted">
          <IconCheck className="h-4 w-4" />
          Asististe
        </span>
      );
    } else if (session.attendance === "no_asistio") {
      state = <span className="font-medium text-muted">No asististe</span>;
    }
  }
  const past = entry.timing === "past";
  return (
    <li className="relative flex gap-0 py-1.5">
      <div className="w-16 shrink-0 whitespace-nowrap pt-3.5 text-right">
        <p className="font-display text-[15px] font-semibold leading-5">{relDayLabel(session.date, today)}</p>
        <p className="text-[13px] leading-[18px] text-muted">{fmtTime(session.start)}</p>
      </div>
      <div className="relative z-10 flex w-4 shrink-0 justify-center pt-[19px]" style={{ marginLeft: 0 }}>
        <span
          aria-hidden="true"
          className={`block h-4 w-4 rounded-full border-2 ${
            highlighted ? "border-accent bg-accent" : past ? "border-line2 bg-line2" : "border-line2 bg-bg"
          }`}
        />
      </div>
      <div
        className={`ml-2.5 min-w-0 flex-1 rounded-2xl border p-3.5 ${
          highlighted ? "border-[1.5px] border-accent bg-surface2" : "border-line bg-surface"
        }`}
      >
        <p className={`font-display text-[17px] font-semibold leading-6 ${past ? "text-muted" : "text-ink"}`}>
          {entry.routineName ?? "Sesión"}
          {entry.recurring && (
            <span className="ml-2 align-middle">
              <FixedTag />
            </span>
          )}
        </p>
        <p className="text-sm leading-5 text-muted">
          {session.focus} · {session.durationMin} min
        </p>
        {state && <p className="mt-2 text-[13px] leading-[18px]">{state}</p>}
        {can?.ok && (
          <>
            <Link prefetch={false} href={`/c/agendar/?reagendar=${encodeURIComponent(session.id)}`} className={action}>
              Reagendar
            </Link>
            <p className="mt-2 text-[13px] leading-[18px] text-muted">
              Podés moverla hasta el <span className="whitespace-nowrap">{closesLabel(can.closesAt)}</span>
            </p>
          </>
        )}
        {can && !can.ok && (
          <>
            <button type="button" aria-expanded={showReason} onClick={() => setShowReason(!showReason)} className={action}>
              Reagendar
            </button>
            {showReason && (
              <div className="anim-fade mt-2 space-y-2">
                <p role="status" className="text-[13px] leading-[18px] text-warn">
                  {can.reason}
                </p>
                {can.coachWhatsappUrl && <CoachWhatsappButton url={can.coachWhatsappUrl} coach={coachFirst} />}
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}
