import { useId } from "react";
import { scalePoints, smoothPath, smoothSegments } from "./path";

export interface ChartPoint {
  label: string;
  value: number;
  /** Texto del valor (se muestra en el último punto y va en el aria-label). */
  text: string;
}

/**
 * Gráfico de línea suave con etiquetas en X. El valor del último punto va a su derecha (la línea
 * nunca pasa por ahí). Con `partialLast`, el último tramo es el mes en curso: punteado, tenue,
 * punto hueco y leyenda "Mes en curso".
 */
export function LineChart({
  points,
  ariaLabel,
  height = 170,
  color = "var(--accent)",
  partialLast = false,
}: {
  points: ChartPoint[];
  ariaLabel: string;
  height?: number;
  color?: string;
  partialLast?: boolean;
}) {
  const gid = useId();
  const W = 340;
  const H = height;
  const top = 34;
  const bottom = H - 38;
  const pts = scalePoints(
    points.map((p) => p.value),
    { left: 20, right: W - 76, top, bottom },
  );
  const last = pts[pts.length - 1];
  const split = partialLast && pts.length > 2;
  const segs = smoothSegments(pts);
  const solid = split ? segs.slice(0, -1).join(" ") : smoothPath(pts);
  const dashed = split ? segs[segs.length - 1] : null;
  const grid = [top, (top + bottom) / 2, bottom];
  const stroke = { fill: "none", stroke: color, strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {grid.map((y) => (
        <line key={y} x1={0} x2={W} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />
      ))}
      {split && (
        <g>
          <line x1={8} x2={26} y1={12} y2={12} stroke={color} strokeWidth={2.5} strokeDasharray="4 4" opacity={0.6} />
          <text x={32} y={16} fontSize={11} fill="var(--muted)">
            Mes en curso
          </text>
        </g>
      )}
      {pts.length > 1 && last && (
        <path className="chart-fade" d={`${smoothPath(pts)} L${last.x},${bottom} L${pts[0].x},${bottom} Z`} fill={`url(#${gid})`} />
      )}
      <g className="chart-fade">
        <path d={solid} {...stroke} />
        {dashed && <path d={dashed} {...stroke} strokeDasharray="4 5" opacity={0.6} />}
        {pts.map((p, i) => {
          const isLast = i === pts.length - 1;
          const hollow = split && isLast;
          return (
            <circle
              key={points[i].label + i}
              cx={p.x}
              cy={p.y}
              r={isLast ? 5 : 3}
              fill={isLast && !hollow ? color : "var(--surface)"}
              stroke={color}
              strokeWidth={2}
            />
          );
        })}
      </g>
      {last && (
        <text x={last.x + 11} y={last.y + 4} textAnchor="start" fontSize={12} fontWeight={700} fill="var(--ink)">
          {points[points.length - 1].text}
        </text>
      )}
      {pts.map((p, i) => (
        <text key={`x${i}`} x={p.x} y={H - 10} textAnchor="middle" fontSize={11} fill="var(--muted)">
          {points[i].label}
        </text>
      ))}
    </svg>
  );
}
