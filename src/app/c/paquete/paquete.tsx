"use client";

import { useState } from "react";
import { GOALS, type PackageOffer } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import {
  buyExtraSession,
  buyExtraSessionSinpe,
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
import { SinpePay } from "../_components/sinpe-pay";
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
  const { client, coachName, pkg, progress, status, offers, extraSessionPriceCRC, pendingPayment } = view;
  const [offerId, setOfferId] = useState<string | null>(null);
  const [useSinpe, setUseSinpe] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [extraStep, setExtraStep] = useState<"cerrado" | "metodo" | "tarjeta" | "sinpe">("cerrado");

  const coach = firstName(coachName);
  const hasCard = Boolean(client.cardLast4);
  const offer: PackageOffer | undefined = offers.find((o) => o.id === offerId) ?? offers[0];
  const sinpeChosen = useSinpe ?? (!hasCard || client.preferredMethod === "sinpe");
  const sinpeWaiting = pkg?.state === "pendiente_sinpe";
  const pillKind = sinpeWaiting ? "pendiente" : status === "vencido" ? "vencido" : "pagado";

  async function payCard() {
    if (!offer || busy) return;
    setBusy(true);
    try {
      await buyPackage(token, offer.id, "card");
      showToast("Pago aprobado. Tu paquete nuevo ya está activo.");
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setBusy(false);
    }
  }

  const sent = () => showToast(`Listo. ${coach} va a confirmar tu SINPE.`);
  const extraBlocked = !pkg || sinpeWaiting || status === "vencido" || Boolean(pendingPayment);

  async function extra() {
    if (busy) return;
    setBusy(true);
    try {
      await buyExtraSession(token);
      showToast("Listo. Sumaste 1 sesión extra a tu paquete.");
      setExtraStep("cerrado");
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

      {pendingPayment && (
        <Card tone="dashed" className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">
            Tu SINPE de {formatCRC(pendingPayment.amountCRC)} está esperando que {coach} lo confirme.
          </p>
          {pendingPayment.receiptDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- data URL local
            <img
              src={pendingPayment.receiptDataUrl}
              alt="Comprobante que enviaste"
              className="h-20 w-16 shrink-0 rounded-lg border border-line object-cover object-top"
            />
          )}
        </Card>
      )}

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

        {pendingPayment ? null : !sinpeChosen && hasCard ? (
          <>
            <Card tone="surface2" className="py-3.5 text-sm">
              Un solo cobro a tu tarjeta •• {client.cardLast4}.
            </Card>
            <Button full disabled={busy || !offer} onClick={payCard}>
              {busy ? "Procesando…" : `Pagar ${offer ? formatCRC(offer.priceCRC) : ""}`}
            </Button>
            <button type="button" onClick={() => setUseSinpe(true)} className="h-11 w-full text-sm font-semibold text-accent-ink">
              Pagar por SINPE en su lugar
            </button>
          </>
        ) : (
          offer && (
            <>
              <SinpePay
                key={offer.id}
                token={token}
                amountCRC={offer.priceCRC}
                onSend={async (reference, receipt) => {
                  await buyPackage(token, offer.id, "sinpe", reference ?? undefined, receipt);
                  sent();
                }}
              />
              {hasCard && (
                <button type="button" onClick={() => setUseSinpe(false)} className="h-11 w-full text-sm font-semibold text-accent-ink">
                  Pagar con mi tarjeta •• {client.cardLast4}
                </button>
              )}
            </>
          )
        )}
      </section>

      <Card tone="surface2" className="mt-1 space-y-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">Sesión extra</p>
            <p className="text-[13px] text-muted">{formatCRC(extraSessionPriceCRC)} · suma 1 a tu paquete</p>
          </div>
          {extraStep === "cerrado" || extraBlocked ? (
            <Button variant="outline" size="sm" disabled={extraBlocked} onClick={() => setExtraStep(hasCard ? "metodo" : "sinpe")}>
              Sumar 1
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setExtraStep("cerrado")}>
              Cancelar
            </Button>
          )}
        </div>
        {!extraBlocked && extraStep === "metodo" && (
          <div className="grid grid-cols-2 gap-2.5">
            <Button size="sm" onClick={() => setExtraStep("tarjeta")}>
              Tarjeta
            </Button>
            <Button size="sm" onClick={() => setExtraStep("sinpe")}>
              SINPE
            </Button>
          </div>
        )}
        {!extraBlocked && extraStep === "tarjeta" && (
          <>
            <p className="text-sm">
              ¿Cobrar {formatCRC(extraSessionPriceCRC)} a tu tarjeta •• {client.cardLast4}?
            </p>
            <Button full size="sm" disabled={busy} onClick={extra}>
              {busy ? "Procesando…" : "Sí, sumar"}
            </Button>
          </>
        )}
        {!extraBlocked && extraStep === "sinpe" && (
          <div className="rounded-2xl bg-bg p-3">
            <SinpePay
              token={token}
              amountCRC={extraSessionPriceCRC}
              onSend={async (reference, receipt) => {
                await buyExtraSessionSinpe(token, reference, receipt);
                setExtraStep("cerrado");
                sent();
              }}
            />
          </div>
        )}
      </Card>
      <p className="text-center text-xs text-muted">Demo: no se cobra nada real.</p>
    </div>
  );
}
