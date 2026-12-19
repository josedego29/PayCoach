import { useId } from "react";
import { scalePoints, smoothPath, smoothSegments } from "./path";

/**
 * Línea mínima sin ejes para tarjetas de número. `label` describe los datos para lectores de pantalla.
 * Con `partialLast`, el último tramo (mes en curso) va punteado, tenue y con punto hueco.
 */
export function Sparkline({
  values,
  label,
  color = "var(--accent)",
  className = "block h-auto w-full",
  partialLast = false,
}: {
  values: number[];
  label: string;
  color?: string;
  className?: string;
  partialLast?: boolean;
}) {
  const gid = useId();
  const W = 320;
  const H = 60;
  const pts = scalePoints(values, { left: 8, right: W - 8, top: 10, bottom: H - 8 });
  const last = pts[pts.length - 1];
  const split = partialLast && pts.length > 2;
  const segs = smoothSegments(pts);
  const solid = split ? segs.slice(0, -1).join(" ") : smoothPath(pts);
  const dashed = split ? segs[segs.length - 1] : null;
  const stroke = { fill: "none", stroke: color, strokeWidth: 2.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className={className}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.25" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {pts.length > 1 && last && (
        <path className="chart-fade" d={`${smoothPath(pts)} L${last.x},${H} L${pts[0].x},${H} Z`} fill={`url(#${gid})`} />
      )}
      <g className="chart-fade">
        <path d={solid} {...stroke} />
        {dashed && <path d={dashed} {...stroke} strokeDasharray="4 5" opacity={0.6} />}
        {split && last && <circle cx={last.x} cy={last.y} r={4} fill="var(--surface)" stroke={color} strokeWidth={2} />}
      </g>
    </svg>
  );
}
