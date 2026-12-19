"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ActionButton";
import { errorMessage } from "@/components/run-action";
import { useRequiredTrainer } from "@/components/useDemo";
import { formatCRC, formatMonth } from "@/lib/format";
import { monthlyReportCsv, monthTotal, today } from "@/lib/services";

function lastMonths(current: string, n: number): string[] {
  const [y, m] = current.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function downloadCsv(csv: string, month: string) {
  const body = csv.startsWith("\uFEFF") ? csv : `\uFEFF${csv}`;
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `paycoach-${month}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Report() {
  const { trainer } = useRequiredTrainer();
  const [selected, setSelected] = useState<string | null>(null);
  if (!trainer) return null;
  const months = lastMonths(today().slice(0, 7), 6);
  const month = selected && months.includes(selected) ? selected : months[0];
  const total = monthTotal(trainer.id, month);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Reporte mensual</h1>
      <nav aria-label="Mes" className="flex flex-wrap gap-2">
        {months.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setSelected(m)}
            aria-current={m === month ? "page" : undefined}
            className={`min-h-11 rounded-full px-3 py-1.5 text-sm font-medium ${
              m === month ? "bg-accent text-bg" : "border border-edge bg-surface text-muted"
            }`}
          >
            {formatMonth(m)}
          </button>
        ))}
      </nav>
      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted">Cobrado en {formatMonth(month)}</p>
        <p className="mt-1 text-4xl font-bold tabular-nums text-accent">{formatCRC(total)}</p>
      </div>
      <ActionButton
        label={`Descargar CSV de ${formatMonth(month)}`}
        run={() => {
          try {
            downloadCsv(monthlyReportCsv(trainer.id, month), month);
            return { ok: "Descargado." };
          } catch (e) {
            return { error: errorMessage(e) };
          }
        }}
      />
      <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
        No es factura electrónica: importalo en tu sistema de facturación.
      </p>
    </div>
  );
}
