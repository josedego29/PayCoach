"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatDate } from "@/lib/format";
import {
  advanceDemoClock,
  demoSimulateCardCharge,
  demoSimulateSinpe,
  getActiveClientToken,
  getDemoTime,
  getDemoTrainerId,
  isPro,
  listDemoClients,
  now,
  resetDemo,
  setActiveClientToken,
  setDemoTime,
  setPro,
  today,
} from "@/lib/services";
import { formatCRC } from "@/lib/format";
import { Button } from "./Button";
import { IconCheck, IconClose } from "./icons";
import { showToast } from "./toast";
import { useDemo } from "./useDemo";

const label = "mb-2.5 text-[13px] font-bold uppercase tracking-[0.06em] text-muted";

function errText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Algo salió mal. Intentá de nuevo.";
}

/** "06:30" → "6:30 a. m." */
function hhmmLabel(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const ap = h < 12 ? "a. m." : "p. m.";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${ap}`;
}

const HOUR_OPTIONS: string[] = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** Hora actual del reloj de la demo, redondeada hacia abajo a 30 min, como "HH:MM". */
function nowHalfHour(): string {
  const d = now();
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const h = parts.find((p) => p.type === "hour")?.value ?? "06";
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return `${h}:${m >= 30 ? "30" : "00"}`;
}

/**
 * Hoja inferior del modo Demo (diseño "Modo demo"): Pagos, Pasar el tiempo, Hora, Ver como y
 * Restablecer. Props: onClose. Normalmente se abre desde DemoPill; usa siempre el tema "cliente".
 */
export function DemoSheet({ onClose }: { onClose: () => void }) {
  useDemo();
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const frozen = getDemoTime();
  const inCoach = pathname.startsWith("/t");
  const activeToken = getActiveClientToken();
  const clients = listDemoClients();
  const trainerId = getDemoTrainerId();
  const pro = isPro(trainerId);

  function plan(next: boolean) {
    if (next === pro) return;
    try {
      setPro(trainerId, next);
      showToast(next ? "PRO activado (simulado)" : "Ahora estás en Free");
    } catch (e) {
      showToast(errText(e), "info");
    }
  }

  async function card() {
    setBusy(true);
    try {
      const r = await demoSimulateCardCharge();
      showToast(r ? `Cobro de ${formatCRC(r.amountCRC)} a ${r.clientName}` : "No hay clientes por cobrar con tarjeta", r ? "success" : "info");
    } catch (e) {
      showToast(errText(e), "info");
    } finally {
      setBusy(false);
    }
  }

  function sinpe() {
    try {
      const r = demoSimulateSinpe();
      showToast(r ? `${r.clientName} reportó un SINPE de ${formatCRC(r.amountCRC)}` : "No hay clientes para simular un SINPE", r ? "success" : "info");
    } catch (e) {
      showToast(errText(e), "info");
    }
  }

  function advance(days: number) {
    try {
      advanceDemoClock(days);
      showToast(`Hoy es ${formatDate(today())}`);
    } catch (e) {
      showToast(errText(e), "info");
    }
  }

  function viewAs(token: string | null) {
    if (token === null) {
      router.push("/t/");
    } else {
      try {
        setActiveClientToken(token);
      } catch (e) {
        showToast(errText(e), "info");
        return;
      }
      router.push("/c/");
    }
    onClose();
  }

  function reset() {
    try {
      resetDemo();
      showToast("Datos de ejemplo restablecidos");
      router.push("/");
      onClose();
    } catch (e) {
      showToast(errText(e), "info");
    }
  }

  const seg = (on: boolean) =>
    `h-11 flex-1 rounded-xl border-[1.5px] text-sm font-semibold ${on ? "border-accent bg-accent/15 text-accent-ink" : "border-line2 text-ink"}`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-[rgba(2,8,16,0.7)]" onClick={onClose}>
      <div
        data-theme="cliente"
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className="anim-sheet mx-auto flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[28px] bg-bg px-6 pt-3 pb-[calc(1.75rem+env(safe-area-inset-bottom))] text-ink"
      >
        <div className="mb-3 h-[5px] w-10 shrink-0 self-center rounded-full bg-[#3f7d8d]" />
        <div className="flex h-11 items-center justify-between">
          <h2 id="demo-sheet-title" className="font-display text-[26px] font-semibold">
            Modo demo
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-5 text-muted">
          Solo para la demostración. Los datos son de ejemplo y se guardan en este navegador.
        </p>

        <section className="mt-6">
          <h3 className={label}>Plan del coach</h3>
          <div className="flex gap-2.5">
            <button type="button" className={seg(!pro)} aria-pressed={!pro} onClick={() => plan(false)}>
              Free
            </button>
            <button type="button" className={seg(pro)} aria-pressed={pro} onClick={() => plan(true)}>
              Pro
            </button>
          </div>
          <p className="mt-2 text-sm text-muted">Para mostrar las dos versiones</p>
        </section>

        <section className="mt-6">
          <h3 className={label}>Pagos</h3>
          <div className="flex flex-col gap-2.5">
            <Button full onClick={card} disabled={busy}>
              Simular cobro con tarjeta
            </Button>
            <Button full variant="outline" onClick={sinpe}>
              Simular SINPE recibido
            </Button>
          </div>
        </section>

        <section className="mt-6">
          <h3 className={label}>Pasar el tiempo</h3>
          <div className="flex gap-2.5">
            {[1, 7, 30].map((d) => (
              <Button key={d} variant="outline" className="flex-1 !px-0" onClick={() => advance(d)}>
                +{d} {d === 1 ? "día" : "días"}
              </Button>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <h3 className={label}>Hora</h3>
          <div className="flex gap-2.5">
            <button type="button" className={seg(frozen === null)} aria-pressed={frozen === null} onClick={() => setDemoTime(null)}>
              Hora real
            </button>
            <button
              type="button"
              className={seg(frozen !== null)}
              aria-pressed={frozen !== null}
              onClick={() => {
                if (frozen === null) setDemoTime(nowHalfHour());
              }}
            >
              Congelar
            </button>
          </div>
          {frozen !== null && (
            <label className="mt-2.5 flex items-center justify-between gap-3 text-sm text-muted">
              Hora congelada
              <select
                value={frozen}
                onChange={(e) => setDemoTime(e.target.value)}
                className="h-11 rounded-xl border-[1.5px] border-line2 bg-surface px-3 text-sm font-semibold text-ink"
              >
                {(HOUR_OPTIONS.includes(frozen) ? HOUR_OPTIONS : [...HOUR_OPTIONS, frozen].sort()).map((t) => (
                  <option key={t} value={t}>
                    {hhmmLabel(t)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>

        <section className="mt-6">
          <h3 className={label}>Ver como</h3>
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
            <li>
              <button type="button" onClick={() => viewAs(null)} className="flex min-h-11 w-full items-center justify-between px-4 text-left text-[15px] font-semibold">
                Coach (Andrés)
                {inCoach && <IconCheck className="h-5 w-5 text-accent" />}
              </button>
            </li>
            {clients.map((c) => (
              <li key={c.accessToken} className="border-t border-line">
                <button type="button" onClick={() => viewAs(c.accessToken)} className="flex min-h-11 w-full items-center justify-between px-4 text-left text-[15px] font-semibold">
                  <span>Cliente: {c.name}</span>
                  {!inCoach && c.accessToken === activeToken && <IconCheck className="h-5 w-5 text-accent" />}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-6 flex flex-col items-center">
          {confirmReset ? (
            <div className="w-full rounded-2xl border border-neg/40 p-4">
              <p className="text-sm leading-5 text-ink">Se borran los cambios que hiciste y vuelven los datos de ejemplo.</p>
              <div className="mt-3 flex gap-2.5">
                <Button variant="outline" size="sm" className="flex-1" onClick={() => setConfirmReset(false)}>
                  Cancelar
                </Button>
                <Button variant="danger" size="sm" className="flex-1" onClick={reset}>
                  Sí, restablecer
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
              Restablecer datos de ejemplo
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
