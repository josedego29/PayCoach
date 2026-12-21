export interface ChartPoint {
  /** Etiqueta del eje X (p. ej. "Jul"). */
  label: string;
  value: number;
  /** Texto del valor ("78,9"); se rotula en el primer y el último punto. */
  text: string;
}

const W = 318;
const H = 112;
const LEFT = 22;
const RIGHT = 296;
const TOP = 34;
const BOTTOM = 83;
const BASE = 96;

/**
 * Gráfico de línea de Medidas: línea recta con puntos, valor rotulado en el primer y el último
 * punto, y las etiquetas de mes abajo. Props: points (del más viejo al más nuevo), ariaLabel,
 * color (por defecto el token de gráficos). Se dibuja dentro de una Card; no trae título.
 */
export function LineChart({
  points,
  ariaLabel,
  color = "var(--chart)",
}: {
  points: ChartPoint[];
  ariaLabel: string;
  color?: string;
}) {
  const n = points.length;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const xs = points.map((_, i) => (n === 1 ? (LEFT + RIGHT) / 2 : LEFT + ((RIGHT - LEFT) * i) / (n - 1)));
  const ys = values.map((v) => (max === min ? (TOP + BOTTOM) / 2 : BOTTOM - ((v - min) / (max - min)) * (BOTTOM - TOP)));
  const line = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="block h-auto w-full" style={{ fontFamily: "var(--font-inter), system-ui, sans-serif" }}>
      <line x1={10} x2={308} y1={BASE} y2={BASE} stroke="var(--line)" strokeWidth={1} />
      {n > 1 && <polyline className="chart-fade" points={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />}
      {xs.map((x, i) => (
        <circle key={i} cx={x} cy={ys[i]} r={i === n - 1 ? 5 : 4} fill={color} stroke="var(--surface)" strokeWidth={2} />
      ))}
      {n > 0 && (
        <text x={Math.max(12, xs[0] - 10)} y={ys[0] - 11} textAnchor="start" fontSize={12} fontWeight={700} fill="var(--ink)">
          {points[0].text}
        </text>
      )}
      {n > 1 && (
        <text x={Math.min(306, xs[n - 1] + 10)} y={ys[n - 1] - 11} textAnchor="end" fontSize={12} fontWeight={700} fill="var(--ink)">
          {points[n - 1].text}
        </text>
      )}
      {xs.map((x, i) => (
        <text key={`l${i}`} x={x} y={109} textAnchor="middle" fontSize={11} fill="var(--muted)">
          {points[i].label}
        </text>
      ))}
    </svg>
  );
}
