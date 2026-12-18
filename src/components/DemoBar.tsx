import Link from "next/link";
import { formatDate } from "@/lib/format";
import { listTrainers, today } from "@/lib/services";
import { advanceDay, resetAll, runCron, selectTrainer } from "@/app/actions";
import { getActiveTrainer } from "@/app/_lib/session";
import { ActionForm, SubmitButton } from "./ActionForm";

export async function DemoBar() {
  const active = await getActiveTrainer();
  const trainers = listTrainers();
  const btn =
    "min-h-9 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60";

  return (
    <div className="bg-slate-900 text-slate-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="font-semibold">Demo — datos y pagos simulados</p>
          <p className="text-slate-300">
            Hoy (demo): <strong className="text-white">{formatDate(today())}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <form action={advanceDay}>
            <button className={btn}>Avanzar 1 día</button>
          </form>
          <ActionForm action={runCron}>
            <SubmitButton variant="secondary" className="!min-h-9 !border-0 !bg-white/10 !px-3 !py-1.5 !text-xs !text-white hover:!bg-white/20">
              Correr cron diario
            </SubmitButton>
          </ActionForm>
          <form action={resetAll}>
            <button className={btn}>Reiniciar demo</button>
          </form>
          <Link href="/demo/whatsapp" className={`${btn} inline-flex items-center`}>
            WhatsApp simulado
          </Link>
        </div>
        <form action={selectTrainer} className="flex flex-wrap items-center gap-2">
          <label htmlFor="bar-trainer" className="text-xs text-slate-300">
            Entrenador:
          </label>
          <select
            id="bar-trainer"
            name="trainerId"
            defaultValue={active?.id ?? ""}
            className="min-h-9 rounded-md bg-white px-2 py-1 text-xs text-slate-900"
          >
            {!active && <option value="">Elegí uno…</option>}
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
