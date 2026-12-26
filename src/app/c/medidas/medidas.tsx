"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { MeasureKey, MeasureSeries } from "@/lib/domain/types";
import { getBrandingForClient, getClientHome, listMeasureSeries } from "@/lib/services";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { ScreenTitle } from "@/components/ScreenTitle";
import { BigChart } from "../_components/BigChart";
import { ClientGate, ExampleNote } from "../_components/gate";
import { decimalEs, monthLabel, monthName } from "../dates";

const SHORT: Record<MeasureKey, string> = { peso: "Peso", grasa: "% de grasa", musculo: "Masa muscular" };
/** Hacia dónde es bueno que se mueva cada medida. */
const GOOD: Record<MeasureKey, 1 | -1> = { peso: -1, grasa: -1, musculo: 1 };

function coachLogo(token: string) {
  const branding = getBrandingForClient(token);
  return {
    src: branding?.logoDataUrl ?? null,
    alt: `Logo de ${branding?.businessName ?? getClientHome(token)?.coachName ?? "tu coach"}`,
  };
}

export function Medidas() {
  return (
    <ClientGate>
      {(token) => (
        <div>
          <ScreenTitle title="Medidas" />
          <Body series={listMeasureSeries(token)} logo={coachLogo(token)} />
          <ExampleNote />
        </div>
      )}
    </ClientGate>
  );
}

function Body({ series, logo }: { series: MeasureSeries[]; logo: { src: string | null; alt: string } }) {
  const [key, setKey] = useState<MeasureKey>("peso");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const s = series.find((x) => x.key === key) ?? series[0];

  if (!s || s.points.length === 0) {
    return (
      <p className="mt-6 rounded-2xl border border-dashed border-line2 p-5 text-center text-sm text-muted">
        Todavía no tenés medidas registradas.
      </p>
    );
  }

  function onKeyDown(e: KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + series.length) % series.length;
    setKey(series[next].key);
    tabs.current[next]?.focus();
  }

  const first = s.points[0];
  const last = s.points[s.points.length - 1];
  const diff = Math.round((last.value - first.value) * 10) / 10;
  const good = diff * GOOD[s.key] > 0;
  const change =
    s.points.length < 2
      ? "Primer registro"
      : diff === 0
        ? `Sin cambios desde ${monthName(first.month)}`
        : `${diff > 0 ? "+" : "−"}${decimalEs(Math.abs(diff))} ${s.unit} desde ${monthName(first.month)}`;

  return (
    <div className="mt-3 space-y-3.5">
      <div role="tablist" aria-label="Medida" className="grid grid-cols-[1fr_1.2fr_1.4fr] gap-1 rounded-2xl border border-line bg-surface p-1">
        {series.map((x, i) => {
          const on = x.key === s.key;
          return (
            <button
              key={x.key}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-${x.key}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setKey(x.key)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`min-h-11 rounded-xl px-1 text-[13px] font-semibold leading-4 ${on ? "bg-accent text-on-accent" : "text-muted"}`}
            >
              {SHORT[x.key]}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${s.key}`}>
        <Card className="p-4">
          <p className="text-sm text-muted">{s.label} actual</p>
          <p className="font-display text-[48px] font-semibold leading-[56px]">
            {decimalEs(last.value)}
            <span className="ml-1.5 text-2xl text-muted">{s.unit}</span>
          </p>
          <div className="flex min-h-6 items-center justify-between gap-3">
            <p className={`text-[15px] font-semibold ${good ? "text-accent-ink" : "text-muted"}`}>{change}</p>
            <ChartLogo src={logo.src} alt={logo.alt} />
          </div>
          <div className="mt-4">
            <BigChart
              key={s.key}
              ariaLabel={`${s.label}: de ${decimalEs(first.value)} a ${decimalEs(last.value)} ${s.unit}`}
              points={s.points.map((p) => ({ label: monthLabel(p.month), value: p.value, text: decimalEs(p.value) }))}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
