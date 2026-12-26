import { shortMonth } from "./labels";

export interface MonthBar {
  /** YYYY-MM */
  month: string;
  value: number;
  /** Texto del valor ("₡120.000"), para el lector de pantalla y el tooltip. */
  text: string;
}

/**
 * Barras por mes con el último (mes actual) resaltado. Hereda el color de texto del contenedor
 * (sirve sobre la tarjeta oscura): las barras anteriores van en ese color tenue y la actual en acento.
 */
export function MonthBars({ bars, height = 72 }: { bars: MonthBar[]; height?: number }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div role="img" aria-label={`Cobrado por mes: ${bars.map((b) => `${shortMonth(b.month)} ${b.text}`).join(", ")}`} className="flex items-end gap-2">
      {bars.map((b, i) => {
        const current = i === bars.length - 1;
        return (
          <div key={b.month} title={`${shortMonth(b.month)}: ${b.text}`} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex w-full items-end justify-center" style={{ height }}>
              <span
                className={`w-full max-w-7 rounded-t-[4px] ${current ? "bg-accent" : "bg-current opacity-25"}`}
                style={{ height: b.value === 0 ? 2 : Math.max(4, Math.round((b.value / max) * height)) }}
              />
            </div>
            <span className={`text-[11px] leading-4 ${current ? "font-bold" : "opacity-70"}`}>{shortMonth(b.month)}</span>
          </div>
        );
      })}
    </div>
  );
}
