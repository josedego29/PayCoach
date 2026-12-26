import type { ChartPoint } from "@/components/charts/LineChart";

const W = 320;
const H = 224;
const LEFT = 24;
const RIGHT = 296;
const TOP = 34;
const BOTTOM = 176;
const BASE = 196;

/** Versión alta del gráfico de línea, para el único gráfico de Medidas. */
export function BigChart({ points, ariaLabel }: { points: ChartPoint[]; ariaLabel: string }) {
  const n = points.length;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const xs = points.map((_, i) => (n === 1 ? (LEFT + RIGHT) / 2 : LEFT + ((RIGHT - LEFT) * i) / (n - 1)));
  const ys = values.map((v) => (max === min ? (TOP + BOTTOM) / 2 : BOTTOM - ((v - min) / (max - min)) * (BOTTOM - TOP)));
  const line = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      {[TOP, (TOP + BOTTOM) / 2, BOTTOM].map((y) => (
        <line key={y} x1={10} x2={310} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} strokeDasharray="3 5" />
      ))}
      <line x1={10} x2={310} y1={BASE} y2={BASE} stroke="var(--line-2)" strokeWidth={1} />
      {n > 1 && <polyline className="chart-fade" points={line} fill="none" stroke="var(--chart)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r={i === n - 1 ? 6.5 : 4.5} fill="var(--chart)" stroke="var(--surface)" strokeWidth={2} />
      ))}
      {xs.map((x, i) =>
        i === 0 || i === n - 1 ? (
          <text key={`v${i}`} x={x} y={ys[i] - 13} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--ink)">
            {points[i].text}
          </text>
        ) : null,
      )}
      {xs.map((x, i) => (
        <text key={`l${i}`} x={x} y={216} textAnchor="middle" fontSize={12} fill="var(--muted)">
          {points[i].label}
        </text>
      ))}
    </svg>
  );
}
