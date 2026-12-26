"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AgendaEntry, FreeSlot } from "@/lib/domain/types";
import {
  bookSession,
  canRescheduleMySession,
  getClientHome,
  getRescheduleAllowance,
  listBlockedDaysForClient,
  listFreeSlots,
  rescheduleMySession,
  today as serviceToday,
} from "@/lib/services";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Skeleton } from "@/components/useDemo";
import { IconCalendar, IconCheck, IconLock } from "@/components/icons";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { CoachWhatsappButton } from "../_components/coach-whatsapp";
import { ClientGate, InvalidLink } from "../_components/gate";
import { addDays, dayNumber, firstName, fmtTime, fullDay, plural, closesLabel, shortDay, weekdayAbbrOf } from "../dates";

export function Agendar() {
  const sessionId = useSearchParams().get("reagendar");
  return (
    <ClientGate>{(token) => (sessionId ? <Reschedule token={token} sessionId={sessionId} /> : <Body token={token} />)}</ClientGate>
  );
}

/** 7 días desde mañana, o desde hoy si todavía quedan espacios hoy. */
function weekFrom(slots: FreeSlot[], today: string): string[] {
  const start = slots.some((s) => s.date === today) ? today : addDays(today, 1);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function Notice({
  title,
  heading,
  text,
  href,
  label,
  extra,
}: {
  title: string;
  heading: string;
  text: string;
  href: string;
  label: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <BackHeader href="/c/" label="Inicio" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">{title}</h1>
      <Card tone="dashed" className="mt-5 space-y-3">
        <p className="text-base font-semibold">{heading}</p>
        <p className="text-sm text-muted">{text}</p>
        {extra}
        <Button href={href} full>
          {label}
        </Button>
      </Card>
    </div>
  );
}

function Reschedule({ token, sessionId }: { token: string; sessionId: string }) {
  // Al confirmar, la sesión cambia en el almacén antes de que termine la navegación.
  const [done, setDone] = useState(false);
  if (done) return <Skeleton />;
  const home = getClientHome(token);
  const allowance = getRescheduleAllowance(token);
  if (!home || !allowance) return <InvalidLink />;
  const coachFirst = firstName(home.coachName);
  const title = "Reagendar sesión";

  const entry = home.sessions.find(
    (e) => e.session.id === sessionId && e.session.attendance === "sin_marcar" && (e.timing === "next" || e.timing === "later"),
  );
  if (!entry) {
    return <Notice title={title} heading="Esa sesión ya no se puede cambiar" text="Revisá tus sesiones en el Inicio." href="/c/" label="Ir al Inicio" />;
  }
  const can = canRescheduleMySession(token, sessionId);
  if (!can.ok) {
    const heading =
      allowance.limit === 0 ? "No se puede reagendar" : allowance.remaining <= 0 ? "No te quedan cambios este mes" : "Ya pasó el plazo";
    return (
      <Notice
        title={title}
        heading={heading}
        text={can.reason}
        href="/c/"
        label="Ir al Inicio"
        extra={can.coachWhatsappUrl && <CoachWhatsappButton url={can.coachWhatsappUrl} coach={coachFirst} />}
      />
    );
  }
  const today = serviceToday();
  const slots = listFreeSlots(token, today, 8);
  return (
    <Picker
      token={token}
      coach={home.coachName}
      days={weekFrom(slots, today)}
      slots={slots}
      mode={{ kind: "mover", entry, remaining: allowance.remaining, closesAt: can.closesAt, onDone: setDone }}
    />
  );
}

function Body({ token }: { token: string }) {
  const home = getClientHome(token);
  const today = serviceToday();
  const slots = home ? listFreeSlots(token, today, 8) : [];
  if (!home) return <InvalidLink />;

  const { progress, status } = home.summary;
  const toBook = progress?.toBook ?? 0;

  if (status === "vencido" || !progress || toBook <= 0) {
    const expired = status === "vencido" || !progress;
    return (
      <Notice
        title="Agendar sesión"
        heading={expired ? "Tu paquete está vencido" : "No te quedan sesiones por agendar"}
        text={
          expired
            ? "Renová tu paquete para volver a elegir espacios."
            : "Ya agendaste todas las sesiones de tu paquete. Si querés más, mirá tu paquete."
        }
        href="/c/paquete/"
        label="Ir a Tu paquete"
      />
    );
  }

  return (
    <Picker
      token={token}
      coach={home.coachName}
      days={weekFrom(slots, today)}
      slots={slots}
      mode={{ kind: "nueva", toBook, total: progress.total }}
    />
  );
}

type Mode =
  | { kind: "nueva"; toBook: number; total: number }
  | { kind: "mover"; entry: AgendaEntry; remaining: number; closesAt: string; onDone: (done: boolean) => void };

const when = (date: string, start: string) => `${shortDay(date).toLowerCase()}, ${fmtTime(start)}`;

function Picker({
  token,
  coach,
  days,
  slots,
  mode,
}: {
  token: string;
  coach: string;
  days: string[];
  slots: FreeSlot[];
  mode: Mode;
}) {
  const router = useRouter();
  const coachFirst = firstName(coach);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedStart, setPickedStart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Arranca en el primer día con su horario fijo libre, o en el primero con espacios.
  const day =
    pickedDay ?? days.find((d) => slots.some((s) => s.date === d && s.reservedForYou)) ?? days.find((d) => slots.some((s) => s.date === d)) ?? days[0];
  const blockedDays = listBlockedDaysForClient(token, days[0], days.length);
  const blockedDay = blockedDays.find((b) => b.date === day);
  // El horario fijo va primero.
  const daySlots = slots.filter((s) => s.date === day).sort((a, b) => Number(b.reservedForYou ?? false) - Number(a.reservedForYou ?? false));
  const slot = daySlots.find((s) => s.start === pickedStart) ?? null;

  function confirm() {
    if (!slot || busy) return;
    setBusy(true);
    try {
      if (mode.kind === "mover") {
        mode.onDone(true);
        rescheduleMySession(token, mode.entry.session.id, slot.date, slot.start);
        showToast("Sesión reagendada.");
      } else {
        bookSession(token, slot.date, slot.start);
        showToast("Sesión agendada.");
      }
      router.push("/c/");
    } catch (e) {
      if (mode.kind === "mover") mode.onDone(false);
      showToast(errorMessage(e), "info");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col pb-24">
      <BackHeader href="/c/" label="Inicio" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">{mode.kind === "mover" ? "Reagendar sesión" : "Agendar sesión"}</h1>
      {mode.kind === "mover" ? (
        <>
          <p className="mt-1 text-sm leading-5 text-muted">Elegí otro espacio libre de {coachFirst}.</p>
          <p className="mt-3 rounded-2xl bg-surface2 px-4 py-3 text-[15px] leading-5">
            De <strong>{when(mode.entry.session.date, mode.entry.session.start)}</strong> a{" "}
            {slot ? <strong>{when(slot.date, slot.start)}</strong> : <span className="text-muted">elegí el nuevo espacio</span>}
            <span className="mt-1 block text-[13px] text-muted">
              {mode.remaining === 1 ? "Te queda 1 cambio" : `Te quedan ${mode.remaining} cambios`} este mes
            </span>
            <span className="block text-[13px] text-muted">Podés moverla hasta el {closesLabel(mode.closesAt)}</span>
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm leading-5 text-muted">
          Elegí un espacio libre de {coachFirst}. Te falta agendar {plural(mode.toBook, "sesión", "sesiones")}.
        </p>
      )}

      <div role="radiogroup" aria-label="Día" className="mt-5 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const on = d === day;
          const blocked = blockedDays.some((b) => b.date === d);
          const empty = blocked || !slots.some((s) => s.date === d);
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={blocked ? `${fullDay(d)}, no atiende` : empty ? `${fullDay(d)}, sin espacios` : fullDay(d)}
              onClick={() => {
                setPickedDay(d);
                setPickedStart(null);
              }}
              className={`flex h-[76px] min-w-0 flex-col items-center justify-center rounded-xl border-[1.5px] ${
                empty
                  ? `border-dashed bg-surface text-muted ${on ? "border-ink" : "border-line2"}`
                  : on
                    ? "border-accent bg-accent text-on-accent"
                    : "border-line2 text-ink"
              } ${blocked ? "opacity-60" : ""}`}
            >
              <span className="text-xs font-bold">{weekdayAbbrOf(d)}</span>
              <span className="font-display text-xl font-semibold leading-6">{dayNumber(d)}</span>
              {blocked && <IconLock className="h-3 w-3" />}
              {empty && (
                <span aria-hidden="true" className="text-center text-[9px] leading-[10px]">
                  {blocked ? "No" : "Sin"}
                  <br />
                  {blocked ? "atiende" : "espacios"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <h2 className="mb-3 mt-6 font-display text-lg font-semibold">Espacios libres · {shortDay(day)}</h2>
      {blockedDay ? (
        <p className="rounded-2xl border border-line p-4 text-sm text-muted">
          {coachFirst} no atiende ese día{blockedDay.reason ? ` (${blockedDay.reason})` : ""}.
        </p>
      ) : daySlots.length === 0 ? (
        <p className="rounded-2xl border border-line p-4 text-sm text-muted">Sin espacios este día. Probá con otro.</p>
      ) : (
        <div role="radiogroup" aria-label="Espacios libres" className="grid grid-cols-3 gap-2.5">
          {daySlots.map((s) => {
            const on = s.start === slot?.start;
            return (
              <button
                key={s.start}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPickedStart(s.start)}
                className={`rounded-xl border-[1.5px] text-sm font-bold ${s.reservedForYou ? "col-span-3 flex h-14 flex-col items-center justify-center" : "h-12"} ${
                  on ? "border-accent bg-accent text-on-accent" : s.reservedForYou ? "border-accent bg-accent/12 text-ink" : "border-line2 text-ink"
                }`}
              >
                {s.reservedForYou && <span className="text-[11px] leading-4">Tu horario fijo</span>}
                {fmtTime(s.start)}
              </button>
            );
          })}
        </div>
      )}

      {slot && mode.kind === "nueva" && (
        <Card tone="surface" className="mt-5 flex items-center gap-3 border-0 bg-surface">
          <IconCalendar className="h-6 w-6 shrink-0 text-accent-ink" />
          <div className="min-w-0">
            <p className="text-base font-semibold">
              {fullDay(slot.date)} · {fmtTime(slot.start)}
            </p>
            <p className="text-[13px] text-muted">
              {slot.durationMin} min con {coachFirst} · usa 1 de tus {mode.total} sesiones
            </p>
          </div>
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg">
        <div className="mx-auto w-full max-w-md px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
          <Button full disabled={!slot || busy} onClick={confirm}>
            <IconCheck className="h-5 w-5" />
            {mode.kind === "mover" ? "Confirmar cambio" : "Confirmar sesión"}
          </Button>
        </div>
      </div>
    </div>
  );
}
