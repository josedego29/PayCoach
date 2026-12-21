"use client";

import { useState } from "react";
import { GOALS, type PackageOffer, type PaymentMethod } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import {
  buyExtraSession,
  buyPackage,
  getClientPackage,
  setClientGoal,
  type ClientPackageView,
} from "@/lib/services";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { FilterChip } from "@/components/FilterChip";
import { IconCheck } from "@/components/icons";
import { errorMessage } from "@/components/run-action";
import { Segments } from "@/components/Segments";
import { StatusPill } from "@/components/StatusPill";
import { showToast } from "@/components/toast";
import { ClientGate, InvalidLink } from "../_components/gate";
import { firstName, longDate, perWeekLabel, plural } from "../dates";

export function Paquete() {
  return (
    <ClientGate>
      {(token) => {
        const view = getClientPackage(token);
        return view ? <Body token={token} view={view} /> : <InvalidLink />;
      }}
    </ClientGate>
  );
}

function Body({ token, view }: { token: string; view: ClientPackageView }) {
  const { client, coachName, coachSinpe, pkg, progress, status, offers, extraSessionPriceCRC, pendingPayment } = view;
  const [offerId, setOfferId] = useState<string | null>(null);
  const [useSinpe, setUseSinpe] = useState<boolean | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmExtra, setConfirmExtra] = useState(false);

  const coach = firstName(coachName);
  const hasCard = Boolean(client.cardLast4);
  const offer: PackageOffer | undefined = offers.find((o) => o.id === offerId) ?? offers[0];
  const sinpeChosen = useSinpe ?? (!hasCard || client.preferredMethod === "sinpe");
  const sinpeWaiting = pkg?.state === "pendiente_sinpe";
  const pillKind = sinpeWaiting ? "pendiente" : status === "vencido" ? "vencido" : "pagado";

  async function pay(method: PaymentMethod) {
    if (!offer || busy) return;
    setBusy(true);
    try {
      await buyPackage(token, offer.id, method, method === "sinpe" ? reference.trim() : undefined);
      setReference("");
      showToast(method === "card" ? "Pago aprobado. Tu paquete nuevo ya está activo." : `Listo. ${coach} va a confirmar tu SINPE.`);
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setBusy(false);
    }
  }

  async function extra() {
    if (busy) return;
    setBusy(true);
    try {
      await buyExtraSession(token);
      showToast("Listo. Sumaste 1 sesión extra a tu paquete.");
      setConfirmExtra(false);
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 pb-2">
      <BackHeader href="/c/" label="Inicio" />
      <h1 className="font-display text-[30px] font-semibold leading-9">Tu paquete</h1>

      <Card tone="surface2" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted">Paquete actual</span>
          <StatusPill kind={pillKind} />
        </div>
        {pkg && progress ? (
          <>
            <p className="font-display text-[22px] font-semibold leading-7">
              {plural(progress.total, "sesión", "sesiones")} · {perWeekLabel(pkg.perWeek, true)}
            </p>
            <Segments total={progress.total} filled={progress.attended} />
            <p className="text-[13px] text-muted">
              {progress.attended} de {plural(progress.total, "sesión", "sesiones")} · vence el {longDate(pkg.expiresOn)}
            </p>
          </>
        ) : (
          <p className="text-base font-semibold">Todavía no tenés un paquete</p>
        )}
      </Card>

      <section className="pt-3">
        <h2 className="mb-3 font-display text-xl font-semibold">Tu meta</h2>
        <div className="flex gap-2 overflow-x-auto">
          {GOALS.map((g) => (
            <FilterChip key={g} label={g} selected={client.goal === g} onClick={() => setClientGoal(token, g)} />
          ))}
        </div>
      </section>

      <section className="space-y-2.5 pt-3">
        <h2 className="mb-3 font-display text-xl font-semibold">Elegí tu próximo paquete</h2>
        <div role="radiogroup" aria-label="Paquetes" className="space-y-2.5">
          {offers.map((o) => {
            const on = o.id === offer?.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setOfferId(o.id)}
                className={`flex min-h-[72px] w-full items-center gap-3.5 rounded-[18px] p-4 text-left ${
                  on ? "border-[1.5px] border-accent bg-surface2" : "border border-line bg-surface"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full ${
                    on ? "bg-accent text-on-accent" : "border-2 border-line2"
                  }`}
                >
                  {on && <IconCheck className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold">{plural(o.sessions, "sesión", "sesiones")}</span>
                  <span className="block text-[13px] text-muted">
                    {perWeekLabel(o.perWeek)} · {plural(o.weeks, "semana", "semanas")}
                  </span>
                </span>
                <span className="font-display text-lg font-semibold">{formatCRC(o.priceCRC)}</span>
              </button>
            );
          })}
        </div>

        {pendingPayment ? (
          <Card tone="dashed">
            <p className="text-sm">
              Tu SINPE de {formatCRC(pendingPayment.amountCRC)} está esperando que {coach} lo confirme.
            </p>
          </Card>
        ) : !sinpeChosen && hasCard ? (
          <>
            <Card tone="surface2" className="py-3.5 text-sm">
              Un solo cobro a tu tarjeta •• {client.cardLast4}.
            </Card>
            <Button full disabled={busy || !offer} onClick={() => pay("card")}>
              {busy ? "Procesando…" : `Pagar ${offer ? formatCRC(offer.priceCRC) : ""}`}
            </Button>
            <button type="button" onClick={() => setUseSinpe(true)} className="h-11 w-full text-sm font-semibold text-accent-ink">
              Pagar por SINPE en su lugar
            </button>
          </>
        ) : (
          <>
            <Card tone="surface2" className="space-y-1 text-sm">
              <p>
                SINPE Móvil al <strong>{coachSinpe}</strong> ({coach})
              </p>
              {offer && <p className="text-muted">Monto: {formatCRC(offer.priceCRC)}</p>}
            </Card>
            <label className="block">
              <span className="mb-1 block text-[13px] text-muted">Referencia del SINPE</span>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                autoComplete="off"
                maxLength={30}
                placeholder="Ej. 123456"
                className="h-12 w-full rounded-xl border-[1.5px] border-line2 bg-transparent px-3.5 text-base text-ink"
              />
            </label>
            <Button full disabled={busy || !offer || reference.trim().length < 6} onClick={() => pay("sinpe")}>
              {busy ? "Enviando…" : "Ya hice el SINPE"}
            </Button>
            {hasCard && (
              <button type="button" onClick={() => setUseSinpe(false)} className="h-11 w-full text-sm font-semibold text-accent-ink">
                Pagar con mi tarjeta •• {client.cardLast4}
              </button>
            )}
          </>
        )}
      </section>

      <Card tone="surface2" className="mt-1 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">Sesión extra</p>
          <p className="text-[13px] text-muted">
            {confirmExtra ? `¿Cobrar ${formatCRC(extraSessionPriceCRC)} a tu tarjeta •• ${client.cardLast4}?` : `${formatCRC(extraSessionPriceCRC)} · se cobra ahora`}
          </p>
        </div>
        {confirmExtra ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirmExtra(false)}>
              No
            </Button>
            <Button size="sm" disabled={busy} onClick={extra}>
              {busy ? "…" : "Sí, sumar"}
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={!pkg || sinpeWaiting || status === "vencido" || !hasCard}
            onClick={() => setConfirmExtra(true)}
          >
            Sumar 1
          </Button>
        )}
      </Card>
      <p className="text-center text-xs text-muted">Demo: no se cobra nada real.</p>
    </div>
  );
}
