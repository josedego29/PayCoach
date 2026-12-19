"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { formatDate } from "@/lib/format";
import { advanceDemoClock, listTrainers, resetDemo, runDailyJob, setActiveTrainer, today } from "@/lib/services";
import { ActionForm, SubmitButton, type ActionState } from "./ActionForm";
import { errorMessage } from "./run-action";
import { showToast } from "./toast";
import { useTrainer } from "./useDemo";

async function runCron(): Promise<ActionState> {
  try {
    const r = await runDailyJob();
    return {
      ok: `Cron del ${formatDate(r.ranOn)}: ${r.remindersSent} recordatorio(s) enviado(s), ${r.skipped} omitido(s).`,
    };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

const btn =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-edge bg-surface2 px-4 py-2 text-sm font-semibold text-ink hover:bg-white/10 disabled:opacity-60";

/**
 * Botón "Demo" discreto que abre una hoja con los controles del demo (reloj, cron, reinicio,
 * bandeja de WhatsApp). `trainerSwitch` agrega el selector de entrenador (solo en el panel).
 */
export function DemoBar({ trainerSwitch = false, className = "" }: { trainerSwitch?: boolean; className?: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const { mounted, trainer } = useTrainer();
  const close = () => ref.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        aria-haspopup="dialog"
        className={`inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-xs font-semibold tracking-wide text-muted hover:text-ink ${className}`}
      >
        Demo
      </button>
      <dialog
        ref={ref}
        aria-labelledby="demo-title"
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
        className="m-0 mx-auto mt-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="demo-title" className="text-lg font-semibold">
              Demo — datos y pagos simulados
            </h2>
            {mounted && (
              <p className="mt-1 text-sm text-muted">
                Hoy (demo): <strong className="text-ink">{formatDate(today())}</strong>
              </p>
            )}
          </div>
          <button type="button" onClick={close} className="min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-accent">
            Cerrar
          </button>
        </div>

        {mounted && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={btn} onClick={() => advanceDemoClock(1)}>
                Avanzar 1 día
              </button>
              <ActionForm action={runCron}>
                <SubmitButton variant="secondary" className="!min-h-11 w-full !rounded-xl">
                  Correr cron diario
                </SubmitButton>
              </ActionForm>
              <button
                type="button"
                className={btn}
                onClick={() => {
                  resetDemo();
                  showToast("Demo reiniciado");
                  close();
                  router.replace("/");
                }}
              >
                Reiniciar demo
              </button>
              <Link prefetch={false} href="/demo/whatsapp/" onClick={close} className={btn}>
                WhatsApp simulado
              </Link>
            </div>

            {trainerSwitch && (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const id = String(new FormData(e.currentTarget).get("trainerId") ?? "");
                  if (!id) return;
                  setActiveTrainer(id);
                  close();
                  router.push("/t/");
                }}
              >
                <label htmlFor="bar-trainer" className="text-sm text-muted">
                  Entrenador:
                </label>
                <select
                  id="bar-trainer"
                  name="trainerId"
                  defaultValue={trainer?.id ?? ""}
                  className="min-h-11 flex-1 rounded-xl border border-edge bg-surface2 px-3 text-sm text-ink"
                >
                  {!trainer && <option value="">Elegí uno…</option>}
                  {listTrainers().map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.tier === "paid" ? "plan pagado" : "plan gratis"})
                    </option>
                  ))}
                </select>
                <button className={btn}>Cambiar</button>
              </form>
            )}

            <Link prefetch={false} href="/" onClick={close} className="block py-2 text-center text-sm font-semibold text-accent">
              Cambiar de rol (portada)
            </Link>
          </div>
        )}
      </dialog>
    </>
  );
}
