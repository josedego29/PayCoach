"use client";

import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { IconArrowLeft, IconChevron } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { SampleNote } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { nextMonth, previousMonth } from "@/components/dates";
import { formatCRC, formatMonth } from "@/lib/format";
import { monthlyReportCsv, monthTotal, today } from "@/lib/services";

export function Report() {
  const { mounted, trainerId } = useTrainerId();
  const [month, setMonth] = useState<string | null>(null);
  if (!mounted || !trainerId) return <Skeleton />;
  const current = today().slice(0, 7);
  const m = month ?? current;
  const total = monthTotal(trainerId, m);

  function download() {
    tryAction(() => {
      const csv = monthlyReportCsv(trainerId!, m);
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `flexivo-${m}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }, "CSV descargado");
  }

  const arrow = "flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface disabled:opacity-40";
  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Reporte del mes</h1>
      <div className="mt-4 flex items-center justify-between">
        <button type="button" aria-label="Mes anterior" className={arrow} onClick={() => setMonth(previousMonth(m))}>
          <IconArrowLeft className="h-5 w-5" />
        </button>
        <p className="font-display text-lg font-semibold capitalize">{formatMonth(m)}</p>
        <button type="button" aria-label="Mes siguiente" className={arrow} disabled={m >= current} onClick={() => setMonth(nextMonth(m))}>
          <IconChevron className="h-5 w-5" />
        </button>
      </div>
      <section className="mt-4 rounded-3xl bg-accent p-5 text-on-accent">
        <p className="text-[15px] font-medium">Total cobrado</p>
        <p className="mt-2 font-display text-[44px] font-bold leading-[1.1] tracking-tight">{formatCRC(total)}</p>
      </section>
      <Button full variant="outline" className="mt-4" onClick={download}>
        Descargar CSV
      </Button>
      <p className="mt-2 text-center text-xs text-muted">Para tu contabilidad: pagos de paquetes y sesiones extra del mes.</p>
      <SampleNote />
    </>
  );
}
