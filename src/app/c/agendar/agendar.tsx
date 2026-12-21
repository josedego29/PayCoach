"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FreeSlot } from "@/lib/domain/types";
import { bookSession, getClientHome, listFreeSlots, today as serviceToday } from "@/lib/services";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { IconCalendar, IconCheck } from "@/components/icons";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { ClientGate, InvalidLink } from "../_components/gate";
import { addDays, dayNumber, firstName, fmtTime, fullDay, plural, shortDay, weekdayAbbrOf } from "../dates";

export function Agendar() {
  return <ClientGate>{(token) => <Body token={token} />}</ClientGate>;
}

function Body({ token }: { token: string }) {
  const home = getClientHome(token);
  const today = serviceToday();
  const slots = home ? listFreeSlots(token, today, 8) : [];
  if (!home) return <InvalidLink />;

  const { progress, status } = home.summary;
  const toBook = progress?.toBook ?? 0;

  if (status === "vencido" || !progress || toBook <= 0) {
    return (
      <div className="flex flex-1 flex-col">
        <BackHeader href="/c/" label="Inicio" />
        <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Agendar sesión</h1>
        <Card tone="dashed" className="mt-5 space-y-3">
          <p className="text-base font-semibold">
            {status === "vencido" || !progress ? "Tu paquete está vencido" : "No te quedan sesiones por agendar"}
          </p>
          <p className="text-sm text-muted">
            {status === "vencido" || !progress
              ? "Renová tu paquete para volver a elegir espacios."
              : "Ya agendaste todas las sesiones de tu paquete. Si querés más, mirá tu paquete."}
          </p>
          <Button href="/c/paquete/" full>
            Ir a Tu paquete
          </Button>
        </Card>
      </div>
    );
  }

  // 7 días desde mañana, o desde hoy si todavía quedan espacios hoy.
  const start = slots.some((s) => s.date === today) ? today : addDays(today, 1);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return <Picker token={token} coach={home.coachName} toBook={toBook} total={progress.total} days={days} slots={slots} />;
}

function Picker({
  token,
  coach,
  toBook,
  total,
  days,
  slots,
}: {
  token: string;
  coach: string;
  toBook: number;
  total: number;
  days: string[];
  slots: FreeSlot[];
}) {
  const router = useRouter();
  const coachFirst = firstName(coach);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedStart, setPickedStart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const day = pickedDay ?? days.find((d) => slots.some((s) => s.date === d)) ?? days[0];
  const daySlots = slots.filter((s) => s.date === day);
  const slot = daySlots.find((s) => s.start === pickedStart) ?? null;

  function confirm() {
    if (!slot || busy) return;
    setBusy(true);
    try {
      bookSession(token, slot.date, slot.start);
      showToast("Sesión agendada.");
      router.push("/c/");
    } catch (e) {
      showToast(errorMessage(e), "info");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col pb-24">
      <BackHeader href="/c/" label="Inicio" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Agendar sesión</h1>
      <p className="mt-1 text-sm leading-5 text-muted">
        Elegí un espacio libre de {coachFirst}. Te falta agendar {plural(toBook, "sesión", "sesiones")}.
      </p>

      <div role="radiogroup" aria-label="Día" className="mt-5 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const on = d === day;
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={fullDay(d)}
              onClick={() => {
                setPickedDay(d);
                setPickedStart(null);
              }}
              className={`flex h-16 min-w-0 flex-col items-center justify-center rounded-xl border-[1.5px] ${
                on ? "border-accent bg-accent text-on-accent" : "border-line2 text-ink"
              }`}
            >
              <span className="text-xs font-bold">{weekdayAbbrOf(d)}</span>
              <span className="font-display text-xl font-semibold leading-6">{dayNumber(d)}</span>
            </button>
          );
        })}
      </div>

      <h2 className="mb-3 mt-6 font-display text-lg font-semibold">Espacios libres · {shortDay(day)}</h2>
      {daySlots.length === 0 ? (
        <p className="rounded-2xl border border-line p-4 text-sm text-muted">No hay espacios libres este día. Probá con otro.</p>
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
                className={`h-12 rounded-xl border-[1.5px] text-sm font-bold ${
                  on ? "border-accent bg-accent text-on-accent" : "border-line2 text-ink"
                }`}
              >
                {fmtTime(s.start)}
              </button>
            );
          })}
        </div>
      )}

      {slot && (
        <Card tone="surface" className="mt-5 flex items-center gap-3 border-0 bg-surface">
          <IconCalendar className="h-6 w-6 shrink-0 text-accent-ink" />
          <div className="min-w-0">
            <p className="text-base font-semibold">
              {fullDay(slot.date)} · {fmtTime(slot.start)}
            </p>
            <p className="text-[13px] text-muted">
              {slot.durationMin} min con {coachFirst} · usa 1 de tus {total} sesiones
            </p>
          </div>
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg">
        <div className="mx-auto w-full max-w-md px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
          <Button full disabled={!slot || busy} onClick={confirm}>
            <IconCheck className="h-5 w-5" />
            Confirmar sesión
          </Button>
        </div>
      </div>
    </div>
  );
}
