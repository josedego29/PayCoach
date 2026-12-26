"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AgendaRow } from "@/components/AgendaRow";
import { BlockDaysSheet, blockedLabel } from "@/components/BlockDaysSheet";
import { Button } from "@/components/Button";
import { addDaysISO, firstName, longDay, mondayOf, time12, time12Parts, WEEKDAY_SHORT, weekdayOfDate } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { IconChevron, IconLock, IconPlus } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, FixedBar, SectionHeader } from "@/components/Section";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Sheet } from "@/components/Sheet";
import { Skeleton, useNow, useTrainerId } from "@/components/useDemo";
import type { AgendaEntry, HHMM, ISODate } from "@/lib/domain/types";
import {
  addSessionForClient,
  cancelSession,
  getTrainerSettings,
  listAgenda,
  listBlockedDays,
  listClients,
  listRecurringSlots,
  rescheduleSession,
  today,
  unblockDay,
} from "@/lib/services";

/** 05:00 a 21:00 cada 15 minutos. */
const TIMES: HHMM[] = Array.from({ length: 65 }, (_, i) => {
  const min = 5 * 60 + i * 15;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
});

type Open = { kind: "move" | "cancel"; entry: AgendaEntry } | { kind: "add" } | { kind: "block" } | null;

export function Agenda() {
  const { mounted, trainerId } = useTrainerId();
  const now = useNow();
  if (!mounted || !trainerId || !now) return <Skeleton />;
  return <Body trainerId={trainerId} nowMs={now.getTime()} />;
}

function Body({ trainerId, nowMs }: { trainerId: string; nowMs: number }) {
  const todayDate = today();
  const linked = useSearchParams().get("dia");
  const [picked, setPicked] = useState<ISODate | null>(linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) ? linked : null);
  const [open, setOpen] = useState<Open>(null);
  const selected = picked ?? todayDate;
  const monday = mondayOf(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
  const week = listAgenda(trainerId, monday, 7);
  const list = week.filter((e) => e.session.date === selected);
  const blocked = new Map(listBlockedDays(trainerId, monday).map((b) => [b.date, b]));
  const selectedBlock = blocked.get(selected);
  // Horarios fijos de ese día que se quedaron sin sesión (p. ej. sin paquete).
  const { workDays } = getTrainerSettings(trainerId);
  const weekday = weekdayOfDate(selected);
  const emptyFixed =
    selected >= todayDate && !selectedBlock && workDays.includes(weekday)
      ? listRecurringSlots(trainerId).filter((r) => r.weekday === weekday && !list.some((e) => e.session.start <= r.start && r.start < e.end))
      : [];
  const rows = [
    ...list.map((entry) => ({ start: entry.session.start, entry, fixed: null })),
    ...emptyFixed.map((fixed) => ({ start: fixed.start, entry: null, fixed })),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const close = () => setOpen(null);

  const arrow = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface";

  return (
    <>
      <ScreenTitle title="Agenda" />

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
          const block = blocked.get(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setPicked(d)}
              aria-pressed={on}
              aria-label={`${longDay(d)}${isToday ? ", hoy" : ""}, ${count === 1 ? "1 sesión" : `${count} sesiones`}${block ? `, ${blockedLabel(block.reason, ": ")}` : ""}`}
              style={block && !on ? { backgroundImage: "repeating-linear-gradient(135deg, var(--line) 0 3px, transparent 3px 8px)" } : undefined}
              className={`flex h-[68px] flex-col items-center justify-center rounded-2xl border-[1.5px] ${
                on ? "border-accent bg-accent text-on-accent" : isToday ? "border-accent bg-surface text-accent-ink" : block ? "border-line2 bg-surface2 text-muted" : "border-line bg-surface text-ink"
              }`}
            >
              <span className="text-xs font-semibold">{WEEKDAY_SHORT[weekdayOfDate(d)]}</span>
              <span className="font-display text-lg font-semibold leading-6">{Number(d.slice(8))}</span>
              {block ? (
                <IconLock className="h-3.5 w-3.5" />
              ) : (
                <span className={`h-1.5 w-1.5 rounded-full ${count ? "bg-current" : "bg-transparent"}`} />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setOpen({ kind: "block" })}>
          <IconLock className="h-4 w-4" /> Bloquear días
        </Button>
      </div>

      <SectionHeader
        title={selected === todayDate ? "Hoy" : longDay(selected)}
        className="mt-3"
        right={<span className="shrink-0 text-[13px] text-muted">{list.length === 1 ? "1 sesión" : `${list.length} sesiones`}</span>}
      />
      {selectedBlock && (
        <div className="mb-2 flex items-center gap-3 rounded-2xl border border-line2 bg-surface2 py-2 pl-4 pr-2">
          <IconLock className="h-5 w-5 shrink-0 text-muted" />
          <p className="min-w-0 flex-1 text-sm font-semibold">{blockedLabel(selectedBlock.reason, " · ")}</p>
          <Button variant="outline" size="sm" onClick={() => tryAction(() => unblockDay(trainerId, selectedBlock.id), "Día desbloqueado")}>
            Desbloquear
          </Button>
        </div>
      )}
      {list.length === 0 && <EmptyNote>No tenés sesiones este día.</EmptyNote>}
      {rows.length > 0 && (
        <ol>
          {rows.map(({ entry: e, fixed }, i) =>
            e ? (
              <AgendaRow
                key={e.session.id}
                entry={e}
                trainerId={trainerId}
                nowMs={nowMs}
                last={i === rows.length - 1}
                onMove={() => setOpen({ kind: "move", entry: e })}
                onCancel={() => setOpen({ kind: "cancel", entry: e })}
              />
            ) : (
              <FixedRow key={fixed.id} start={fixed.start} name={firstName(fixed.clientName)} />
            ),
          )}
        </ol>
      )}

      <div className="h-20" />
      <FixedBar aboveNav>
        <Button full onClick={() => setOpen({ kind: "add" })}>
          <IconPlus className="h-5 w-5" /> Agregar sesión
        </Button>
      </FixedBar>

      {open?.kind === "block" && (
        <BlockDaysSheet trainerId={trainerId} initialDate={selected < todayDate ? todayDate : selected} onClose={close} onGoTo={setPicked} />
      )}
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

/** Espacio guardado para un horario fijo que no tiene sesión: solo informa. */
function FixedRow({ start, name }: { start: HHMM; name: string }) {
  const t = time12Parts(start);
  return (
    <li data-fixed className="flex items-center">
      <p className="w-[60px] flex-none pr-1 text-right text-[13px] leading-4 text-muted">
        {t.time}
        <span className="block text-xs">{t.ap}</span>
      </p>
      <div className="relative w-6 flex-none self-stretch" aria-hidden="true">
        <div className="absolute inset-y-0 left-[11px] w-0.5 bg-line" />
      </div>
      <p className="my-1 min-w-0 flex-1 truncate rounded-2xl border border-dashed border-line2 px-3.5 py-2.5 text-sm text-muted">Fijo · {name}</p>
    </li>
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
