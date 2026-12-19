/** Anillo de progreso. `pct` de 0 a 100; el valor va al centro. */
export function Ring({
  pct,
  label,
  size = 84,
  color = "var(--teal)",
}: {
  pct: number;
  label: string;
  size?: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const stroke = 9;
  const r = (100 - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={label} className="block shrink-0">
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
      <circle
        className="ring-arc"
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(c * clamped) / 100} ${c}`}
        transform="rotate(-90 50 50)"
      />
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fontSize={24} fontWeight={700} fill="var(--ink)">
        {clamped}%
      </text>
    </svg>
  );
}
