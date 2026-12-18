import Link from "next/link";
import type { Metadata } from "next";
import { formatCRC, formatMonth } from "@/lib/format";
import { monthTotal, today } from "@/lib/services";
import { requireTrainer } from "../../_lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reporte" };

function lastMonths(current: string, n: number): string[] {
  const [y, m] = current.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const trainer = await requireTrainer();
  const months = lastMonths(today().slice(0, 7), 6);
  const { mes } = await searchParams;
  const month = mes && months.includes(mes) ? mes : months[0];
  const total = monthTotal(trainer.id, month);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Reporte mensual</h1>
      <nav aria-label="Mes" className="flex flex-wrap gap-2">
        {months.map((m) => (
          <Link
            key={m}
            href={`/t/reporte?mes=${m}`}
            aria-current={m === month ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              m === month ? "bg-teal-700 text-white" : "border border-slate-300 bg-white text-slate-800"
            }`}
          >
            {formatMonth(m)}
          </Link>
        ))}
      </nav>
      <div className="rounded-xl bg-teal-700 p-4 text-white">
        <p className="text-sm text-teal-100">Cobrado en {formatMonth(month)}</p>
        <p className="text-3xl font-bold">{formatCRC(total)}</p>
      </div>
      <a
        href={`/api/reports/${month}`}
        download
        className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
      >
        Descargar CSV de {formatMonth(month)}
      </a>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        No es factura electrónica: importalo en tu sistema de facturación.
      </p>
    </div>
  );
}
