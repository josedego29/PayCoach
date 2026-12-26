"use client";

import { useState, type FormEvent } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { IconChevron, IconPlus, IconTrash } from "@/components/icons";
import { errorMessage, tryAction } from "@/components/run-action";
import { Sheet } from "@/components/Sheet";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { PackageOffer } from "@/lib/domain/types";
import { offerLabel } from "../../clientes/nuevo/form";
import { formatCRC } from "@/lib/format";
import {
  createPackageOffer,
  deletePackageOffer,
  getExtraSessionPrice,
  listPackageOffers,
  setExtraSessionPrice,
  updatePackageOffer,
} from "@/lib/services";

const MAX_OFFERS = 8;

export function Packages() {
  const { mounted, trainerId } = useTrainerId();
  /** null = cerrada; "new" = agregar; si no, el id del paquete que se edita. */
  const [editing, setEditing] = useState<string | null>(null);
  if (!mounted || !trainerId) return <Skeleton />;
  const offers = listPackageOffers(trainerId);
  const extra = getExtraSessionPrice(trainerId);
  const current = offers.find((o) => o.id === editing) ?? null;
  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Paquetes que vendés</h1>
      <p className="mt-1 text-sm text-muted">Cada paquete se cobra una sola vez. Los cambios no afectan a los paquetes ya comprados.</p>
      <ul className="mt-4 flex flex-col gap-2.5">
        {offers.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              onClick={() => setEditing(o.id)}
              aria-haspopup="dialog"
              className="flex min-h-[68px] w-full items-center gap-3 rounded-2xl border border-line/70 bg-surface px-4 py-2.5 text-left shadow-card"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-5">{offerLabel(o)}</span>
                <span className="block font-display text-lg font-bold">{formatCRC(o.priceCRC)}</span>
              </span>
              <IconChevron className="h-5 w-5 shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      <Button full variant="outline" className="mt-3 !border-accent !text-accent-ink" disabled={offers.length >= MAX_OFFERS} onClick={() => setEditing("new")}>
        <IconPlus className="h-5 w-5" /> Agregar paquete
      </Button>
      {offers.length >= MAX_OFFERS && <p className="mt-1.5 text-center text-xs text-muted">Podés tener hasta {MAX_OFFERS} paquetes.</p>}
      <ExtraPrice key={extra} trainerId={trainerId} price={extra} />
      {(editing === "new" || current) && <OfferSheet trainerId={trainerId} offer={current} onClose={() => setEditing(null)} />}
    </>
  );
}

function ExtraPrice({ trainerId, price }: { trainerId: string; price: number }) {
  const [value, setValue] = useState(String(price));
  return (
    <Card tone="surface2" className="mt-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          tryAction(() => setExtraSessionPrice(trainerId, Number(value)), "Precio de la sesión extra actualizado");
        }}
      >
        <Field label="Precio de la sesión extra (₡)" hint={`Ahora: ${formatCRC(price)}`}>
          {(id) => <input id={id} inputMode="numeric" className={`${inputClass} h-12 bg-bg`} value={value} onChange={(e) => setValue(e.target.value)} />}
        </Field>
        <Button type="submit" size="sm" className="mt-3">
          Guardar precio
        </Button>
      </form>
    </Card>
  );
}

function OfferSheet({ trainerId, offer, onClose }: { trainerId: string; offer: PackageOffer | null; onClose: () => void }) {
  const [sessions, setSessions] = useState(offer ? String(offer.sessions) : "");
  const [free, setFree] = useState(offer ? offer.perWeek === null : false);
  const [perWeek, setPerWeek] = useState(offer?.perWeek ? String(offer.perWeek) : "2");
  const [weeks, setWeeks] = useState(offer ? String(offer.weeks) : "4");
  const [price, setPrice] = useState(offer ? String(offer.priceCRC) : "");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const input = { sessions: Number(sessions), perWeek: free ? null : Number(perWeek), weeks: Number(weeks), priceCRC: Number(price) };
    try {
      if (offer) updatePackageOffer(trainerId, offer.id, input);
      else createPackageOffer(trainerId, input);
      showToast(offer ? "Paquete actualizado" : "Paquete agregado");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const f = (label: string, v: string, set: (s: string) => void) => (
    <Field label={label}>{(id) => <input id={id} inputMode="numeric" className={`${inputClass} h-12`} value={v} onChange={(e) => set(e.target.value)} />}</Field>
  );

  return (
    <Sheet title={offer ? "Editar paquete" : "Agregar paquete"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="flex gap-1.5" role="group" aria-label="Frecuencia">
          <FilterChip label="Por semana" selected={!free} onClick={() => setFree(false)} />
          <FilterChip label="A tu ritmo" selected={free} onClick={() => setFree(true)} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {f("Sesiones", sessions, setSessions)}
          {!free && f("Por semana", perWeek, setPerWeek)}
          {f("Semanas de vigencia", weeks, setWeeks)}
          {f("Precio (₡)", price, setPrice)}
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm font-medium text-neg">
            {error}
          </p>
        )}
        <Button type="submit" full className="mt-4">
          Guardar
        </Button>
        {offer &&
          (confirming ? (
            <div className="mt-3">
              <p className="text-sm">¿Quitar el paquete de {offer.sessions} sesiones? Los ya comprados no cambian.</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="flex-1"
                  onClick={() => {
                    if (tryAction(() => deletePackageOffer(trainerId, offer.id), "Paquete quitado")) onClose();
                  }}
                >
                  Sí, quitar
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" full className="mt-2" onClick={() => setConfirming(true)}>
              <IconTrash className="h-4 w-4" /> Quitar
            </Button>
          ))}
      </form>
    </Sheet>
  );
}
