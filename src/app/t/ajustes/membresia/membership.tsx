"use client";

import { useState, type FormEvent } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { MembershipSummary } from "@/components/membership";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SampleNote, SectionHeader } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { formatCRC, formatDate } from "@/lib/format";
import { getMembership, payMembershipNow, setMembershipCancelAtPeriodEnd, setMembershipCard } from "@/lib/services";

export function MembershipScreen() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const m = getMembership(trainerId);
  const [digits, setDigits] = useState("");
  const [changing, setChanging] = useState(false);
  const askCard = !m.cardLast4 || changing;

  function saveCard(e: FormEvent) {
    e.preventDefault();
    if (tryAction(() => setMembershipCard(trainerId, digits), "Tarjeta guardada")) {
      setDigits("");
      setChanging(false);
    }
  }

  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Tu membresía</h1>

      <Card className="mt-3 !rounded-3xl !p-5">
        <MembershipSummary m={m} />
      </Card>

      <Card className="mt-3">
        <h2 className="text-base font-semibold">Tarjeta</h2>
        {!askCard && (
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="font-display text-lg font-semibold">•• {m.cardLast4}</p>
            <button type="button" onClick={() => setChanging(true)} className="h-11 text-sm font-semibold text-accent-ink">
              Cambiar tarjeta
            </button>
          </div>
        )}
        {askCard && (
          <form onSubmit={saveCard} className="mt-2">
            <Field label="Últimos 4 dígitos" hint="Demo: solo se guardan los últimos 4.">
              {(id) => (
                <input
                  id={id}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={digits}
                  onChange={(e) => setDigits(e.target.value.replace(/\D/g, ""))}
                  className={`${inputClass} bg-bg`}
                  placeholder="1234"
                />
              )}
            </Field>
            <Button type="submit" size="sm" variant="outline" full className="mt-3">
              Guardar tarjeta
            </Button>
          </form>
        )}
      </Card>

      <Button full className="mt-4" disabled={!m.cardLast4} onClick={() => tryAction(() => payMembershipNow(trainerId), "Pago de membresía registrado (simulado)")}>
        Pagar ahora
      </Button>
      {!m.cardLast4 && <p className="mt-1.5 text-center text-xs text-muted">Guardá una tarjeta para poder pagar.</p>}
      {m.status !== "vencida" && (
        <Button
          full
          variant="outline"
          className="mt-2.5"
          onClick={() =>
            tryAction(
              () => setMembershipCancelAtPeriodEnd(trainerId, !m.cancelAtPeriodEnd),
              m.cancelAtPeriodEnd ? "Se va a volver a renovar" : "Listo, no se va a renovar",
            )
          }
        >
          {m.cancelAtPeriodEnd ? "Volver a renovar" : "No renovar"}
        </Button>
      )}

      <SectionHeader title="Historial" />
      {m.history.length === 0 ? (
        <EmptyNote>Todavía no hay cobros.</EmptyNote>
      ) : (
        <ul>
          {m.history.map((h, i) => (
            <li key={`${h.date}-${i}`} className={`flex min-h-14 items-center justify-between gap-3 ${i === 0 ? "" : "border-t border-line"}`}>
              <span className="text-sm">{formatDate(h.date)}</span>
              <span className="font-display text-base font-semibold">{formatCRC(h.amountCRC)}</span>
            </li>
          ))}
        </ul>
      )}
      <SampleNote />
    </>
  );
}
