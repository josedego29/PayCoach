"use client";

import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Field, inputClass } from "@/components/Field";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { PackageOffer } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import { getExtraSessionPrice, listPackageOffers, updatePackageOffer } from "@/lib/services";

export function Packages() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  const offers = listPackageOffers(trainerId);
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
      <Card tone="surface2" className="mt-3">
        <p className="text-[13px] font-semibold text-muted">Sesión extra</p>
        <p className="font-display text-xl font-semibold">{formatCRC(getExtraSessionPrice(trainerId))}</p>
      </Card>
    </>
  );
}

function OfferCard({ trainerId, offer }: { trainerId: string; offer: PackageOffer }) {
  const [sessions, setSessions] = useState(String(offer.sessions));
  const [perWeek, setPerWeek] = useState(offer.perWeek === null ? "" : String(offer.perWeek));
  const [weeks, setWeeks] = useState(String(offer.weeks));
  const [price, setPrice] = useState(String(offer.priceCRC));
  const [error, setError] = useState<string | null>(null);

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
      <Button size="sm" className="mt-3" onClick={save}>
        Guardar cambios
      </Button>
    </Card>
  );
}
