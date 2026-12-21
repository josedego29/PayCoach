"use client";

import { listMeasureSeries } from "@/lib/services";
import { Card } from "@/components/Card";
import { LineChart } from "@/components/charts/LineChart";
import { ScreenTitle } from "@/components/ScreenTitle";
import { ClientGate, ExampleNote } from "../_components/gate";
import { decimalEs, monthLabel } from "../dates";

export function Medidas() {
  return (
    <ClientGate>
      {(token) => {
        const series = listMeasureSeries(token);
        return (
          <div>
            <ScreenTitle title="Medidas" />
            <div className="mt-2 space-y-3.5">
              {series.map((s) => (
                <Card key={s.key} className="p-4">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-base font-semibold">{s.label}</h2>
                    <span className="text-sm text-muted">{s.unit}</span>
                  </div>
                  <LineChart
                    ariaLabel={`${s.label}: de ${decimalEs(s.points[0]?.value ?? 0)} a ${decimalEs(s.points[s.points.length - 1]?.value ?? 0)} ${s.unit}`}
                    points={s.points.map((p) => ({ label: monthLabel(p.month), value: p.value, text: decimalEs(p.value) }))}
                  />
                </Card>
              ))}
            </div>
            <ExampleNote />
          </div>
        );
      }}
    </ClientGate>
  );
}
