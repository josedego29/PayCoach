import { monthlyReportCsv } from "@/lib/services";

/** Descarga el CSV de un mes (con BOM para que Excel lea las tildes). Lanza el error de services. */
export function downloadMonthCsv(trainerId: string, month: string): void {
  const csv = monthlyReportCsv(trainerId, month);
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `flexivo-${month}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
