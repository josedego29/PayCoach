"use client";

import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { IconCard, IconCheck, IconClock, IconMessage, IconStar } from "@/components/icons";
import { RecurringSuggestion } from "@/components/RecurringSuggestion";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SampleNote } from "@/components/Section";
import { Skeleton, useNow, useTrainerId } from "@/components/useDemo";
import { clockCR, dayCR, time12 } from "@/components/dates";
import type { CoachNotification } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import { listNotifications, markAttendance } from "@/lib/services";

function relative(n: CoachNotification, now: Date): string {
  const at = new Date(n.at);
  if (n.kind === "asistencia") {
    return dayCR(at) === dayCR(now) ? time12(clockCR(at)) : "Ayer";
  }
  const diffMin = Math.floor((now.getTime() - at.getTime()) / 60000);
  if (dayCR(at) === dayCR(now)) {
    if (diffMin < 1) return "Ahora";
    if (diffMin < 60) return `${diffMin} min`;
    return `${Math.floor(diffMin / 60)} h`;
  }
  const yesterday = dayCR(new Date(now.getTime() - 86400000));
  if (dayCR(at) === yesterday) return "Ayer";
  const [, m, d] = dayCR(at).split("-");
  return `${d}/${m}`;
}

export function Notifications() {
  const { mounted, trainerId } = useTrainerId();
  const now = useNow();
  if (!mounted || !trainerId || !now) return <Skeleton />;
  const all = listNotifications(trainerId);
  const todayKey = dayCR(now);
  const hoy = all.filter((n) => dayCR(new Date(n.at)) === todayKey);
  const antes = all.filter((n) => dayCR(new Date(n.at)) !== todayKey);

  return (
    <>
      <BackHeader href="/t/" label="Panel" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Notificaciones</h1>
      {all.length === 0 && <div className="mt-5"><EmptyNote>No tenés notificaciones por ahora.</EmptyNote></div>}
      <Group title="Hoy" items={hoy} trainerId={trainerId} now={now} />
      <Group title="Antes" items={antes} trainerId={trainerId} now={now} />
      <SampleNote />
    </>
  );
}

function Group({ title, items, trainerId, now }: { title: string; items: CoachNotification[]; trainerId: string; now: Date }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-5">
      <h2 className="mb-2 text-[13px] font-bold uppercase tracking-[0.06em] text-muted">{title}</h2>
      <div className="flex flex-col gap-3">
        {items.map((n) => (
          n.kind === "horario_fijo" ? (
            <RecurringSuggestion key={n.id} trainerId={trainerId} clientId={n.clientId} clientName={n.clientName} detail={n.detail} />
          ) : (
            <Item key={n.id} n={n} trainerId={trainerId} now={now} />
          )
        ))}
      </div>
    </section>
  );
}

type ItemNotification = Exclude<CoachNotification, { kind: "horario_fijo" }>;

function Icon({ kind }: { kind: ItemNotification["kind"] }) {
  const map = {
    asistencia: { Ic: IconClock, cls: "bg-warn/12 text-warn-deep" },
    pago_recibido: { Ic: IconCheck, cls: "bg-accent/12 text-accent-deep" },
    deuda: { Ic: IconCard, cls: "bg-neg/12 text-neg-deep" },
    por_terminar: { Ic: IconStar, cls: "bg-warn/12 text-warn-deep" },
  } as const;
  const { Ic, cls } = map[kind];
  return (
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${cls}`}>
      <Ic className="h-5 w-5" />
    </span>
  );
}

function Item({ n, trainerId, now }: { n: ItemNotification; trainerId: string; now: Date }) {
  let title = "";
  let body = "";
  if (n.kind === "asistencia") {
    title = `¿${n.clientName} asistió?`;
    body = `Su sesión de ${time12(n.session.start)} ya terminó.`;
  } else if (n.kind === "pago_recibido") {
    title = `${n.clientName} pagó ${formatCRC(n.payment.amountCRC)}`;
    body = n.detail;
  } else if (n.kind === "deuda") {
    title = `${n.clientName} debe ${formatCRC(n.amountCRC)}`;
    body = n.detail;
  } else {
    title = `${n.clientName} casi termina`;
    body = n.detail;
  }
  const marked = n.kind === "asistencia" ? n.session.attendance : "sin_marcar";

  return (
    <article className="rounded-[20px] border border-line/70 bg-surface p-4 shadow-card">
      <div className="flex gap-3">
        <Icon kind={n.kind} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold leading-[22px]">{title}</h3>
            <span className="shrink-0 text-[13px] text-muted">{relative(n, now)}</span>
          </div>
          <p className="mt-0.5 text-sm leading-5 text-muted">{body}</p>
        </div>
      </div>
      {n.kind === "asistencia" &&
        (marked === "sin_marcar" ? (
          <div className="mt-3 flex gap-2.5">
            <Button size="sm" className="flex-1" onClick={() => tryAction(() => markAttendance(trainerId, n.session.id, "asistio"))}>
              Asistió
            </Button>
            <Button size="sm" variant="danger" className="flex-1" onClick={() => tryAction(() => markAttendance(trainerId, n.session.id, "no_asistio"))}>
              No asistió
            </Button>
          </div>
        ) : (
          <p className="mt-3 flex items-center justify-between text-sm font-semibold">
            <span className={marked === "asistio" ? "text-accent-ink" : "text-neg"}>{marked === "asistio" ? "Marcado: asistió" : "Marcado: no asistió"}</span>
            <button type="button" className="h-11 px-2 text-[13px] text-muted" onClick={() => tryAction(() => markAttendance(trainerId, n.session.id, "sin_marcar"))}>
              Deshacer
            </button>
          </p>
        ))}
      {n.kind === "deuda" && (
        <div className="mt-3 rounded-xl bg-bg px-3.5 py-3">
          {n.whatsappText ? (
            <>
              <p className="flex items-center gap-1.5 text-[13px] font-bold text-accent-ink">
                <IconMessage className="h-4 w-4" /> Mensaje enviado por WhatsApp
              </p>
              <p className="mt-1 text-sm leading-5">{n.whatsappText}</p>
            </>
          ) : (
            <p className="text-sm text-muted">Aviso por WhatsApp apagado</p>
          )}
        </div>
      )}
    </article>
  );
}
