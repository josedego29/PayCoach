"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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

export function DemoBar() {
  const router = useRouter();
  const { mounted, trainer } = useTrainer();
  const btn =
    "min-h-9 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60";

  if (!mounted) {
    return (
      <div className="bg-slate-900 pt-[env(safe-area-inset-top)] text-slate-100">
        <div className="mx-auto max-w-3xl px-4 py-3 text-sm">
          <p className="font-semibold">Demo — datos y pagos simulados</p>
        </div>
      </div>
    );
  }

  const trainers = listTrainers();

  return (
    <div className="bg-slate-900 pt-[env(safe-area-inset-top)] text-slate-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="font-semibold">Demo — datos y pagos simulados</p>
          <p className="text-slate-300">
            Hoy (demo): <strong className="text-white">{formatDate(today())}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <button type="button" className={btn} onClick={() => advanceDemoClock(1)}>
            Avanzar 1 día
          </button>
          <ActionForm action={runCron}>
            <SubmitButton variant="secondary" className="!min-h-9 !border-0 !bg-white/10 !px-3 !py-1.5 !text-xs !text-white hover:!bg-white/20">
              Correr cron diario
            </SubmitButton>
          </ActionForm>
          <button
            type="button"
            className={btn}
            onClick={() => {
              resetDemo();
              showToast("Demo reiniciado");
              router.replace("/");
            }}
          >
            Reiniciar demo
          </button>
          <Link prefetch={false} href="/demo/whatsapp/" className={`${btn} inline-flex items-center`}>
            WhatsApp simulado
          </Link>
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const id = String(new FormData(e.currentTarget).get("trainerId") ?? "");
            if (!id) return;
            setActiveTrainer(id);
            router.push("/t/");
          }}
        >
          <label htmlFor="bar-trainer" className="text-xs text-slate-300">
            Entrenador:
          </label>
          <select
            id="bar-trainer"
            name="trainerId"
            defaultValue={trainer?.id ?? ""}
            className="min-h-9 rounded-md bg-white px-2 py-1 text-xs text-slate-900"
          >
            {!trainer && <option value="">Elegí uno…</option>}
            {trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.tier === "paid" ? "plan pagado" : "plan gratis"})
              </option>
            ))}
          </select>
          <button className={btn}>Cambiar</button>
        </form>
      </div>
    </div>
  );
}
