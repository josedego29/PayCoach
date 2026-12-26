"use client";

import { useSearchParams } from "next/navigation";
import { BackHeader } from "@/components/BackHeader";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { LineChart } from "@/components/charts/LineChart";
import { shortDay } from "@/components/charts/labels";
import { firstName } from "@/components/dates";
import { EmptyNote, MissingState, SampleNote } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { ExerciseProgress, WeightLog } from "@/lib/domain/types";
import { getBranding, getClientProgress, getClientSummary, getTrainer } from "@/lib/services";

/** Registros que entran en el gráfico sin que las fechas se encimen. */
const CHART_LOGS = 6;

const kg = (n: number) => `${String(n).replace(".", ",")} kg`;

/** "4×10", "4 series", "10 reps" o "—" */
function volume(l: WeightLog): string {
  if (l.sets && l.reps) return `${l.sets}×${l.reps}`;
  if (l.sets) return l.sets === 1 ? "1 serie" : `${l.sets} series`;
  if (l.reps) return `${l.reps} reps`;
  return "—";
}

export function Progress() {
  const id = useSearchParams().get("cliente");
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  const client = id ? getClientSummary(trainerId, id)?.client : null;
  if (!client) {
    return <MissingState title="No encontramos a ese cliente" href="/t/clientes/" label="Volver a Clientes" />;
  }
  const all = getClientProgress(trainerId, client.id);
  const logged = all.filter((e) => e.logs.length > 0);
  const rest = all.filter((e) => e.logs.length === 0);
  const b = getBranding(trainerId);
  const logo = { src: b.logoDataUrl, alt: `Logo de ${b.businessName ?? getTrainer(trainerId)?.name ?? "tu negocio"}` };

  return (
    <>
      <BackHeader href={`/t/cliente/?id=${client.id}`} label={client.name} />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Progreso</h1>
      <p className="mt-1 text-sm text-muted">Lo que {firstName(client.name)} registró en sus ejercicios.</p>

      <div className="mt-4 flex flex-col gap-3">
        {logged.length === 0 && (
          <EmptyNote>
            {firstName(client.name)} todavía no ha registrado pesos. Cuando anote uno desde Rutinas en su app, acá vas a ver cómo avanza.
          </EmptyNote>
        )}
        {logged.map((e) => (
          <ExerciseCard key={e.exerciseId} exercise={e} logo={logo} />
        ))}
      </div>

      {logged.length > 0 && rest.length > 0 && (
        <p className="mt-4 text-[13px] leading-5 text-muted">Sin registros todavía: {rest.map((e) => e.name).join(", ")}.</p>
      )}
      <SampleNote />
    </>
  );
}

function ExerciseCard({ exercise, logo }: { exercise: ExerciseProgress; logo: { src: string | null; alt: string } }) {
  const last = exercise.logs[exercise.logs.length - 1];
  const shown = exercise.logs.slice(-CHART_LOGS);
  return (
    <Card className="!rounded-3xl">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold leading-6">{exercise.name}</h2>
          {exercise.muscle && <p className="text-[13px] text-muted">{exercise.muscle}</p>}
        </div>
        <ChartLogo src={logo.src} alt={logo.alt} />
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <dt className="text-xs font-semibold text-muted">Mejor marca</dt>
          <dd className="font-display text-lg font-bold">{exercise.best ? kg(exercise.best.kg) : "—"}</dd>
          {exercise.best && <dd className="text-xs text-muted">{shortDay(exercise.best.date)}</dd>}
        </div>
        <div>
          <dt className="text-xs font-semibold text-muted">Último registro</dt>
          <dd className="font-display text-lg font-bold">{kg(last.kg)}</dd>
          <dd className="text-xs text-muted">
            {shortDay(last.date)} · {volume(last)}
          </dd>
        </div>
      </dl>
      <LineChart
        ariaLabel={`Peso en ${exercise.name}: ${shown.map((l) => `${shortDay(l.date)} ${kg(l.kg)}`).join(", ")}`}
        points={shown.map((l) => ({ label: shortDay(l.date), value: l.kg, text: kg(l.kg) }))}
      />
      <ul aria-label="Series y repeticiones" className="mt-2 flex flex-wrap gap-1.5">
        {[...shown].reverse().map((l) => (
          <li key={l.id} className="rounded-full bg-bg px-2.5 py-1 text-xs">
            <span className="text-muted">{shortDay(l.date)}</span> <span className="font-semibold">{volume(l)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
