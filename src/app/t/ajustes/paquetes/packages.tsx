"use client";

import { useState, type FormEvent } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { IconPlus, IconTrash } from "@/components/icons";
import { errorMessage, tryAction } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { PackageOffer } from "@/lib/domain/types";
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
  const [adding, setAdding] = useState(false);
  if (!mounted || !trainerId) return <Skeleton />;
  const offers = listPackageOffers(trainerId);
  const extra = getExtraSessionPrice(trainerId);
  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Paquetes que vendés</h1>
      <p className="mt-1 text-sm text-muted">Cada paquete se cobra una sola vez. Los cambios no afectan a los paquetes ya comprados.</p>
      <div className="mt-4 flex flex-col gap-3">
        {offers.map((o) => (
          <OfferCard key={`${o.id}-${o.sessions}-${o.perWeek}-${o.weeks}-${o.priceCRC}`} trainerId={trainerId} offer={o} />
        ))}
      </div>
      {adding ? (
        <NewOfferForm trainerId={trainerId} onClose={() => setAdding(false)} />
      ) : (
        <Button full variant="outline" className="mt-3 !border-accent !text-accent-ink" disabled={offers.length >= MAX_OFFERS} onClick={() => setAdding(true)}>
          <IconPlus className="h-5 w-5" /> Agregar paquete
        </Button>
      )}
      {offers.length >= MAX_OFFERS && <p className="mt-1.5 text-center text-xs text-muted">Podés tener hasta {MAX_OFFERS} paquetes.</p>}
      <ExtraPrice key={extra} trainerId={trainerId} price={extra} />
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

function NewOfferForm({ trainerId, onClose }: { trainerId: string; onClose: () => void }) {
  const [sessions, setSessions] = useState("");
  const [free, setFree] = useState(false);
  const [perWeek, setPerWeek] = useState("2");
  const [weeks, setWeeks] = useState("4");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      createPackageOffer(trainerId, {
        sessions: Number(sessions),
        perWeek: free ? null : Number(perWeek),
        weeks: Number(weeks),
        priceCRC: Number(price),
      });
      showToast("Paquete agregado");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const f = (label: string, v: string, set: (s: string) => void) => (
    <Field label={label}>
      {(id) => <input id={id} inputMode="numeric" className={`${inputClass} h-12 bg-bg`} value={v} onChange={(e) => set(e.target.value)} />}
    </Field>
  );

  return (
    <Card tone="accent" className="mt-3">
      <form onSubmit={submit} aria-label="Paquete nuevo">
        <h2 className="font-display text-lg font-semibold">Paquete nuevo</h2>
        <div className="mt-2 flex gap-1.5" role="group" aria-label="Frecuencia">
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
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="outline" className="flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button size="sm" type="submit" className="flex-1">
            Guardar paquete
          </Button>
        </div>
      </form>
    </Card>
  );
}

function OfferCard({ trainerId, offer }: { trainerId: string; offer: PackageOffer }) {
  const [sessions, setSessions] = useState(String(offer.sessions));
  const [perWeek, setPerWeek] = useState(offer.perWeek === null ? "" : String(offer.perWeek));
  const [weeks, setWeeks] = useState(String(offer.weeks));
  const [price, setPrice] = useState(String(offer.priceCRC));
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  function save() {
    setError(null);
    try {
      updatePackageOffer(trainerId, offer.id, {
        sessions: Number(sessions),
        perWeek: perWeek.trim() === "" ? null : Number(perWeek),
        weeks: Number(weeks),
        priceCRC: Number(price),
      });
      showToast("Paquete actualizado");
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const f = (label: string, v: string, set: (s: string) => void, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} inputMode="numeric" className={`${inputClass} h-12 bg-bg`} value={v} onChange={(e) => set(e.target.value)} />}
    </Field>
  );

  return (
    <Card>
      <div className="grid grid-cols-2 gap-3">
        {f("Sesiones", sessions, setSessions)}
        {f("Por semana", perWeek, setPerWeek, "Vacío = a tu ritmo")}
        {f("Semanas de vigencia", weeks, setWeeks)}
        {f("Precio (₡)", price, setPrice)}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-neg">
          {error}
        </p>
      )}
      {confirming ? (
        <div className="mt-3">
          <p className="text-sm">¿Quitar el paquete de {offer.sessions} sesiones? Los ya comprados no cambian.</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button size="sm" variant="danger" className="flex-1" onClick={() => tryAction(() => deletePackageOffer(trainerId, offer.id), "Paquete quitado")}>
              Sí, quitar
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex justify-between gap-2">
          <Button size="sm" onClick={save}>
            Guardar cambios
          </Button>
          <Button size="sm" variant="danger" onClick={() => setConfirming(true)} aria-label={`Quitar el paquete de ${offer.sessions} sesiones`}>
            <IconTrash className="h-4 w-4" /> Quitar
          </Button>
        </div>
      )}
    </Card>
  );
}
