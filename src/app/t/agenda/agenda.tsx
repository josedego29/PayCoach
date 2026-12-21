"use client";

import { useState, type FormEvent } from "react";
import { AgendaRow } from "@/components/AgendaRow";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { addDaysISO, longDay, mondayOf, time12, WEEKDAY_SHORT, weekdayOfDate } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { IconChevron, IconPlus } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, FixedBar, SectionHeader } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import { Skeleton, useNow, useTrainerId } from "@/components/useDemo";
import type { AgendaEntry, HHMM, ISODate } from "@/lib/domain/types";
import { addSessionForClient, cancelSession, listAgenda, listClients, rescheduleSession, today } from "@/lib/services";

/** 05:00 a 21:00 cada 15 minutos. */
const TIMES: HHMM[] = Array.from({ length: 65 }, (_, i) => {
  const min = 5 * 60 + i * 15;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
});

type Open = { kind: "move" | "cancel"; entry: AgendaEntry } | { kind: "add" } | null;

export function Agenda() {
  const { mounted, trainerId } = useTrainerId();
  const now = useNow();
  if (!mounted || !trainerId || !now) return <Skeleton />;
  return <Body trainerId={trainerId} nowMs={now.getTime()} />;
}

function Body({ trainerId, nowMs }: { trainerId: string; nowMs: number }) {
  const todayDate = today();
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const selected = picked ?? todayDate;
  const monday = mondayOf(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
  const week = listAgenda(trainerId, monday, 7);
  const list = week.filter((e) => e.session.date === selected);
  const close = () => setOpen(null);

  const arrow = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface";

  return (
    <>
      <BackHeader href="/t/" label="Panel" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Agenda</h1>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="Semana anterior" className={arrow} onClick={() => setPicked(addDaysISO(selected, -7))}>
          <IconChevron className="h-5 w-5 rotate-180" />
        </button>
        <p className="text-sm font-semibold text-muted">
          Semana del {Number(monday.slice(8))}/{Number(monday.slice(5, 7))} al {Number(days[6].slice(8))}/{Number(days[6].slice(5, 7))}
        </p>
        <button type="button" aria-label="Semana siguiente" className={arrow} onClick={() => setPicked(addDaysISO(selected, 7))}>
          <IconChevron className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-1">
        {days.map((d) => {
          const on = d === selected;
          const isToday = d === todayDate;
          const count = week.filter((e) => e.session.date === d).length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setPicked(d)}
              aria-pressed={on}
              aria-label={`${longDay(d)}${isToday ? ", hoy" : ""}, ${count === 1 ? "1 sesión" : `${count} sesiones`}`}
              className={`flex h-[68px] flex-col items-center justify-center rounded-2xl border-[1.5px] ${
                on ? "border-accent bg-accent text-on-accent" : isToday ? "border-accent bg-surface text-accent-ink" : "border-line bg-surface text-ink"
              }`}
            >
              <span className="text-xs font-semibold">{WEEKDAY_SHORT[weekdayOfDate(d)]}</span>
              <span className="font-display text-lg font-semibold leading-6">{Number(d.slice(8))}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${count ? "bg-current" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>

      <SectionHeader
        title={selected === todayDate ? "Hoy" : longDay(selected)}
        className="mt-5"
        right={<span className="shrink-0 text-[13px] text-muted">{list.length === 1 ? "1 sesión" : `${list.length} sesiones`}</span>}
      />
      {list.length === 0 ? (
        <EmptyNote>No tenés sesiones este día.</EmptyNote>
      ) : (
        <ol>
          {list.map((e, i) => (
            <AgendaRow
              key={e.session.id}
              entry={e}
              trainerId={trainerId}
              nowMs={nowMs}
              last={i === list.length - 1}
              onMove={() => setOpen({ kind: "move", entry: e })}
              onCancel={() => setOpen({ kind: "cancel", entry: e })}
            />
          ))}
        </ol>
      )}

      <div className="h-24" />
      <FixedBar>
        <Button full onClick={() => setOpen({ kind: "add" })}>
          <IconPlus className="h-5 w-5" /> Agregar sesión
        </Button>
      </FixedBar>

      {open?.kind === "add" && (
        <AddSheet trainerId={trainerId} initialDate={selected < todayDate ? todayDate : selected} onClose={close} onDone={setPicked} />
      )}
      {open?.kind === "move" && <MoveSheet trainerId={trainerId} entry={open.entry} onClose={close} onDone={setPicked} />}
      {open?.kind === "cancel" && (
        <Sheet title="Cancelar sesión" onClose={close}>
          <p className="text-sm leading-5">
            ¿Cancelar la sesión de {open.entry.clientName} del {longDay(open.entry.session.date).toLowerCase()} a las {time12(open.entry.session.start)}? No
            se descuenta: la sesión queda por agendar otra vez.
          </p>
          <div className="mt-4 flex gap-2.5">
            <Button variant="outline" className="flex-1" onClick={close}>
              Volver
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={() => {
                if (tryAction(() => cancelSession(trainerId, open.entry.session.id), "Sesión cancelada")) close();
              }}
            >
              Sí, cancelar
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function DateTimeFields({
  date,
  time,
  setDate,
  setTime,
}: {
  date: ISODate;
  time: HHMM;
  setDate: (d: ISODate) => void;
  setTime: (t: HHMM) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Fecha">
        {(id) => <input id={id} type="date" required min={today()} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} px-3`} />}
      </Field>
      <Field label="Hora">
        {(id) => (
          <select id={id} value={time} onChange={(e) => setTime(e.target.value)} className={`${inputClass} px-3`}>
            {TIMES.map((t) => (
              <option key={t} value={t}>
                {time12(t)}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  );
}

function MoveSheet({
  trainerId,
  entry,
  onClose,
  onDone,
}: {
  trainerId: string;
  entry: AgendaEntry;
  onClose: () => void;
  onDone: (date: ISODate) => void;
}) {
  const { session } = entry;
  const [date, setDate] = useState<ISODate>(session.date < today() ? today() : session.date);
  const [time, setTime] = useState<HHMM>(TIMES.includes(session.start) ? session.start : TIMES[0]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (tryAction(() => rescheduleSession(trainerId, session.id, date, time), "Sesión movida")) {
      onDone(date);
      onClose();
    }
  }

  return (
    <Sheet title={`Mover sesión de ${entry.clientName}`} onClose={onClose}>
      <form onSubmit={submit}>
        <DateTimeFields date={date} time={time} setDate={setDate} setTime={setTime} />
        <Button type="submit" full className="mt-4">
          Mover sesión
        </Button>
      </form>
    </Sheet>
  );
}

function AddSheet({
  trainerId,
  initialDate,
  onClose,
  onDone,
}: {
  trainerId: string;
  initialDate: ISODate;
  onClose: () => void;
  onDone: (date: ISODate) => void;
}) {
  const clients = listClients(trainerId, "todos");
  const [clientId, setClientId] = useState("");
  const [date, setDate] = useState<ISODate>(initialDate);
  const [time, setTime] = useState<HHMM>("07:00");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (tryAction(() => addSessionForClient(trainerId, clientId, date, time), "Sesión agendada")) {
      onDone(date);
      onClose();
    }
  }

  return (
    <Sheet title="Agregar sesión" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Cliente">
          {(id) => (
            <select id={id} required value={clientId} onChange={(e) => setClientId(e.target.value)} className={inputClass}>
              <option value="">Elegí un cliente</option>
              {clients.map((c) => (
                <option key={c.client.id} value={c.client.id}>
                  {c.client.name} · {c.progress?.toBook ?? 0} por agendar
                </option>
              ))}
            </select>
          )}
        </Field>
        <DateTimeFields date={date} time={time} setDate={setDate} setTime={setTime} />
        <Button type="submit" full className="mt-1">
          Agendar sesión
        </Button>
      </form>
    </Sheet>
  );
}
