"use client";

import { useId, useState, type FormEvent } from "react";
import { BigChart } from "@/app/c/_components/BigChart";
import { decimalEs, monthLabel } from "@/app/c/dates";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { longDay } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { IconPlus, IconTrash } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, SectionHeader } from "@/components/Section";
import { Sheet } from "@/components/Sheet";
import type { MeasureKey, Measurement } from "@/lib/domain/types";
import {
  addMeasurement,
  deleteMeasurement,
  getBranding,
  getClientMeasureSeries,
  getTrainer,
  listClientMeasurements,
  today,
} from "@/lib/services";

const MEASURES: { key: MeasureKey; short: string; field: string; unit: string }[] = [
  { key: "peso", short: "Peso", field: "Peso (kg)", unit: "kg" },
  { key: "grasa", short: "% de grasa", field: "Grasa (%)", unit: "%" },
  { key: "musculo", short: "Masa muscular", field: "Músculo (kg)", unit: "kg" },
];

const summary = (m: Measurement) => MEASURES.map((x) => `${decimalEs(m.values[x.key])} ${x.unit}`).join(" · ");

/** Sección "Medidas" del detalle del cliente: gráfico, registrar y borrar mediciones. */
export function ClientMeasures({ trainerId, clientId }: { trainerId: string; clientId: string }) {
  const [key, setKey] = useState<MeasureKey>("peso");
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const measurements = listClientMeasurements(trainerId, clientId);
  const series = getClientMeasureSeries(trainerId, clientId).find((s) => s.key === key);
  const points = series?.points ?? [];
  const last = measurements[0];
  const branding = getBranding(trainerId);

  return (
    <>
      <SectionHeader title="Medidas" className="mt-6" />
      <Button full variant="outline" onClick={() => setAdding(true)} aria-haspopup="dialog" className="mb-3">
        <IconPlus className="h-5 w-5" /> Registrar medición
      </Button>
      {!last ? (
        <EmptyNote>Todavía no hay mediciones de este cliente.</EmptyNote>
      ) : (
        <Card>
          <div role="group" aria-label="Medida" className="flex flex-wrap gap-1.5">
            {MEASURES.map((m) => (
              <FilterChip key={m.key} label={m.short} selected={key === m.key} onClick={() => setKey(m.key)} />
            ))}
          </div>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">Última medición · {longDay(last.date).toLowerCase()}</p>
              <p className="font-display text-[40px] font-semibold leading-[48px]">
                {decimalEs(last.values[key])}
                <span className="ml-1.5 text-xl text-muted">{series?.unit}</span>
              </p>
            </div>
            <ChartLogo src={branding.logoDataUrl} alt={`Logo de ${branding.businessName ?? getTrainer(trainerId)?.name ?? "tu negocio"}`} />
          </div>
          {series && points.length > 0 && (
            <div className="mt-2">
              <BigChart
                key={key}
                ariaLabel={`${series.label}: de ${decimalEs(points[0].value)} a ${decimalEs(points[points.length - 1].value)} ${series.unit}`}
                points={points.slice(-8).map((p) => ({ label: monthLabel(p.month), value: p.value, text: decimalEs(p.value) }))}
              />
            </div>
          )}
          <ul className="mt-2">
            {measurements.map((m) => (
              <li key={m.id} className="border-t border-line">
                <div className="flex min-h-14 items-center gap-2">
                  <span className="min-w-0 flex-1 py-1.5">
                    <span className="block text-sm font-semibold">{longDay(m.date)}</span>
                    <span className="block text-[13px] text-muted">{summary(m)}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Borrar medición del ${longDay(m.date).toLowerCase()}`}
                    aria-expanded={confirmId === m.id}
                    onClick={() => setConfirmId(confirmId === m.id ? null : m.id)}
                    className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:text-neg"
                  >
                    <IconTrash className="h-5 w-5" />
                  </button>
                </div>
                {confirmId === m.id && (
                  <div className="pb-2.5">
                    <p className="text-sm">¿Borrar esta medición? No se puede deshacer.</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirmId(null)}>
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        className="flex-1"
                        onClick={() => {
                          if (tryAction(() => deleteMeasurement(trainerId, m.id), "Medición borrada")) setConfirmId(null);
                        }}
                      >
                        Sí, borrar
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {adding && <MeasureSheet trainerId={trainerId} clientId={clientId} last={last} takenDates={measurements.map((m) => m.date)} onClose={() => setAdding(false)} />}
    </>
  );
}

function MeasureSheet({
  trainerId,
  clientId,
  last,
  takenDates,
  onClose,
}: {
  trainerId: string;
  clientId: string;
  last: Measurement | undefined;
  takenDates: string[];
  onClose: () => void;
}) {
  const [date, setDate] = useState(today());
  const [values, setValues] = useState<Record<MeasureKey, string>>(() => ({
    peso: last ? decimalEs(last.values.peso) : "",
    grasa: last ? decimalEs(last.values.grasa) : "",
    musculo: last ? decimalEs(last.values.musculo) : "",
  }));
  const hintId = useId();
  const replaces = takenDates.includes(date);

  function submit(e: FormEvent) {
    e.preventDefault();
    const parse = (v: string) => (v.trim() ? Number(v.trim().replace(",", ".")) : Number.NaN);
    const numbers = { peso: parse(values.peso), grasa: parse(values.grasa), musculo: parse(values.musculo) };
    if (tryAction(() => addMeasurement(trainerId, clientId, date, numbers), replaces ? "Medición actualizada" : "Medición guardada")) onClose();
  }

  return (
    <Sheet title="Registrar medición" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3" aria-describedby={hintId}>
        <p id={hintId} className="text-[13px] text-muted">
          {last ? "Vienen los datos de la última medición: cambiá solo lo nuevo." : "Anotá los tres valores."}
        </p>
        <Field label="Fecha">
          {(id) => <input id={id} type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />}
        </Field>
        {replaces && (
          <p role="status" className="text-sm font-semibold">
            Ya hay una medición ese día; se va a reemplazar.
          </p>
        )}
        <div className="grid grid-cols-3 gap-2.5">
          {MEASURES.map((m) => (
            <Field key={m.key} label={m.field}>
              {(id) => (
                <input
                  id={id}
                  inputMode="decimal"
                  required
                  value={values[m.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [m.key]: e.target.value }))}
                  className={`${inputClass} px-2 text-center font-display text-lg font-semibold`}
                />
              )}
            </Field>
          ))}
        </div>
        <Button type="submit" full className="mt-1">
          Guardar
        </Button>
      </form>
    </Sheet>
  );
}
