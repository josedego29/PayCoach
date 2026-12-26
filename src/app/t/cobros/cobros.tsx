"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { LineChart } from "@/components/charts/LineChart";
import { shortMonth } from "@/components/charts/labels";
import { downloadMonthCsv } from "@/components/download";
import { IconChevron } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import { EmptyNote, MissingState, SampleNote, SectionHeader } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { formatCRC, formatDateTimeCR, formatMonth } from "@/lib/format";
import { getBranding, getTrainer, listMonthCollections, listMonthPayments } from "@/lib/services";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "₡182.000" → "₡182k" para rotular sin chocar. */
const compact = (n: number) => (n >= 1000 ? `₡${Math.round(n / 1000)}k` : `₡${n}`);

export function Collections() {
  const month = useSearchParams().get("mes");
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return month ? <MonthDetail trainerId={trainerId} month={month} /> : <Overview trainerId={trainerId} />;
}

function useLogo(trainerId: string) {
  const b = getBranding(trainerId);
  return { src: b.logoDataUrl, alt: `Logo de ${b.businessName ?? getTrainer(trainerId)?.name ?? "tu negocio"}` };
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="!rounded-2xl !p-3.5">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 font-display text-[22px] font-bold leading-7">{value}</p>
      {note && <p className="text-xs text-muted">{note}</p>}
    </Card>
  );
}

function Overview({ trainerId }: { trainerId: string }) {
  const months = listMonthCollections(trainerId, 12);
  const logo = useLogo(trainerId);
  const now = months[months.length - 1];
  const prev = months[months.length - 2];
  const six = months.slice(-6);
  const avg = Math.round(six.reduce((n, m) => n + m.totalCRC, 0) / Math.max(1, six.length));
  const pct = prev.totalCRC > 0 ? Math.round(((now.totalCRC - prev.totalCRC) / prev.totalCRC) * 100) : null;
  const methods = [
    { label: "Tarjeta", value: six.reduce((n, m) => n + m.byMethod.card, 0) },
    { label: "SINPE Móvil", value: six.reduce((n, m) => n + m.byMethod.sinpe, 0) },
  ];
  const methodMax = Math.max(1, ...methods.map((m) => m.value));

  return (
    <>
      <BackHeader href="/t/" label="Panel" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Cobros</h1>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Stat label="Este mes" value={formatCRC(now.totalCRC)} note={capital(formatMonth(now.month))} />
        <Stat
          label="Mes anterior"
          value={formatCRC(prev.totalCRC)}
          note={pct === null ? "Sin comparación" : `Este mes: ${pct >= 0 ? "↑" : "↓"} ${Math.abs(pct)}%`}
        />
        <Stat label="Promedio 6 meses" value={formatCRC(avg)} />
        <Stat label="Pagos del mes" value={String(now.paymentsCount)} />
      </div>

      <Card className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Tendencia de 12 meses</h2>
          <ChartLogo src={logo.src} alt={logo.alt} />
        </div>
        <LineChart
          ariaLabel={`Cobrado en los últimos 12 meses: ${months.map((m) => `${shortMonth(m.month)} ${formatCRC(m.totalCRC)}`).join(", ")}`}
          points={months.map((m, i) => ({ label: i % 2 === months.length % 2 ? "" : shortMonth(m.month), value: m.totalCRC, text: compact(m.totalCRC) }))}
        />
      </Card>

      <Card className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Por método</h2>
          <ChartLogo src={logo.src} alt={logo.alt} />
        </div>
        <p className="text-xs text-muted">Últimos 6 meses</p>
        <ul className="mt-2 flex flex-col gap-3">
          {methods.map((m) => (
            <li key={m.label}>
              <div className="flex justify-between text-sm">
                <span className="font-semibold">{m.label}</span>
                <span className="font-display font-semibold">{formatCRC(m.value)}</span>
              </div>
              <div className="mt-1 h-2.5 rounded-full bg-track">
                <div className="h-2.5 rounded-full bg-chart" style={{ width: `${Math.round((m.value / methodMax) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <SectionHeader title="Por mes" />
      <ul>
        {[...months].reverse().map((m, i) => (
          <li key={m.month}>
            <Link prefetch={false} href={`/t/cobros/?mes=${m.month}`} className={`flex min-h-14 items-center gap-3 ${i === 0 ? "" : "border-t border-line"}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{capital(formatMonth(m.month))}</span>
                <span className="block text-[13px] text-muted">{m.paymentsCount === 1 ? "1 pago" : `${m.paymentsCount} pagos`}</span>
              </span>
              <span className="font-display text-base font-semibold">{formatCRC(m.totalCRC)}</span>
              <IconChevron className="h-5 w-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <SampleNote />
    </>
  );
}

function MonthDetail({ trainerId, month }: { trainerId: string; month: string }) {
  let rows: ReturnType<typeof listMonthPayments>;
  try {
    rows = listMonthPayments(trainerId, month);
  } catch {
    return <MissingState title="No encontramos ese mes" href="/t/cobros/" label="Volver a Cobros" />;
  }
  const total = rows.reduce((n, r) => n + r.payment.amountCRC, 0);
  return (
    <>
      <BackHeader href="/t/cobros/" label="Cobros" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">{capital(formatMonth(month))}</h1>
      <p className="mt-1 font-display text-2xl font-bold">{formatCRC(total)}</p>
      <p className="text-sm text-muted">{rows.length === 1 ? "1 pago" : `${rows.length} pagos`}</p>
      <Button full variant="outline" className="mt-4" onClick={() => tryAction(() => downloadMonthCsv(trainerId, month), "CSV descargado")}>
        Descargar CSV
      </Button>
      <div className="mt-3">
        {rows.length === 0 && <EmptyNote>No hubo pagos este mes.</EmptyNote>}
        <ul>
          {rows.map(({ payment: p, clientName }, i) => (
            <li key={p.id} className={`flex min-h-16 items-center gap-3 py-2 ${i === 0 ? "" : "border-t border-line"}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold">{clientName}</p>
                <p className="text-[13px] text-muted">
                  {formatDateTimeCR(p.confirmedAt ?? p.createdAt).slice(0, 5)} · {p.method === "card" ? "Tarjeta" : "SINPE Móvil"} ·{" "}
                  {p.kind === "sesion_extra" ? "Sesión extra" : "Paquete"}
                </p>
              </div>
              <span className="font-display text-base font-semibold">{formatCRC(p.amountCRC)}</span>
            </li>
          ))}
        </ul>
      </div>
      <SampleNote />
    </>
  );
}
