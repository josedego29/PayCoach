"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { ProLock } from "@/components/Pro";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { FREE_CLIENT_LIMIT, GOALS, type Goal, type PackageOffer, type PaymentMethod } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import { countClients, createClient, isPro, listPackageOffers } from "@/lib/services";

export function offerLabel(o: PackageOffer): string {
  return `${o.sessions} sesiones · ${o.perWeek ? `${o.perWeek} por semana` : "a tu ritmo"} · ${o.weeks} semanas`;
}

export function NewClientForm() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Form trainerId={trainerId} />;
}

function Form({ trainerId }: { trainerId: string }) {
  const router = useRouter();
  const offers = listPackageOffers(trainerId);
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [goal, setGoal] = useState<Goal>("Bajar grasa");
  const [offerId, setOfferId] = useState<string>(offers[0]?.id ?? "");
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [error, setError] = useState<string | null>(null);
  const pro = isPro(trainerId);
  const count = countClients(trainerId).todos;
  const atLimit = !pro && count >= FREE_CLIENT_LIMIT;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const c = createClient(trainerId, { name, whatsapp, goal, offerId, method });
      showToast(`${c.name} ya es tu cliente`);
      router.push(`/t/cliente/?id=${c.id}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <BackHeader href="/t/clientes/" label="Clientes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Nuevo cliente</h1>
      {!pro && (
        <p className="mt-1 text-sm text-muted">
          {count} de {FREE_CLIENT_LIMIT} clientes en Free
        </p>
      )}
      {atLimit && (
        <ProLock feature="clientes_ilimitados" className="mt-3">
          Llegaste al límite de Free.
        </ProLock>
      )}
      <form onSubmit={submit} className="mt-5 flex flex-col gap-4 pb-4">
        <Field label="Nombre">
          {(id) => <input id={id} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder="Nombre y apellido" />}
        </Field>
        <Field label="WhatsApp" hint="Con o sin +506, por ejemplo 8888-7777.">
          {(id) => <input id={id} className={inputClass} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" placeholder="8888-7777" />}
        </Field>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">Meta</p>
          <div className="flex flex-wrap gap-1.5">
            {GOALS.map((g) => (
              <FilterChip key={g} label={g} selected={goal === g} onClick={() => setGoal(g)} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">Paquete inicial</p>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Paquete inicial">
            {offers.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={offerId === o.id}
                onClick={() => setOfferId(o.id)}
                className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border-[1.5px] px-4 py-2 text-left ${
                  offerId === o.id ? "border-accent bg-accent/15" : "border-line bg-surface"
                }`}
              >
                <span className="text-sm font-semibold">{offerLabel(o)}</span>
                <span className="font-display text-base font-semibold">{formatCRC(o.priceCRC)}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-muted">¿Cómo pagó?</p>
          <div className="flex gap-1.5">
            <FilterChip label="Tarjeta" selected={method === "card"} onClick={() => setMethod("card")} />
            <FilterChip label="SINPE Móvil" selected={method === "sinpe"} onClick={() => setMethod("sinpe")} />
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-neg/10 px-3 py-2 text-sm font-medium text-neg">
            {error}
          </p>
        )}
        <Button type="submit" full disabled={atLimit}>
          Crear cliente
        </Button>
      </form>
    </>
  );
}
