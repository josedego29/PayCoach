"use client";

import { BackHeader } from "@/components/BackHeader";
import { time12, WEEK_ORDER, WEEKDAY_LONG } from "@/components/dates";
import { ListRow } from "@/components/ListRow";
import { EmptyNote, SectionHeader } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { listRecurringSlots } from "@/lib/services";

export function FixedTimes() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const slots = listRecurringSlots(trainerId);
  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Horarios fijos</h1>
      <p className="mt-1 text-sm leading-5 text-muted">
        Se agendan solos cada semana y no se ofrecen a otros clientes. Para cambiarlos, entrá al cliente.
      </p>
      {slots.length === 0 && (
        <div className="mt-4">
          <EmptyNote>Todavía no hay horarios fijos.</EmptyNote>
        </div>
      )}
      {WEEK_ORDER.filter((d) => slots.some((s) => s.weekday === d)).map((day) => (
        <section key={day}>
          <SectionHeader title={WEEKDAY_LONG[day]} className="mt-4" />
          {slots
            .filter((s) => s.weekday === day)
            .map((s, i) => (
              <ListRow key={s.id} first={i === 0} title={s.clientName} subtitle={time12(s.start)} href={`/t/cliente/?id=${s.clientId}`} />
            ))}
        </section>
      ))}
    </>
  );
}
