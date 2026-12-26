/**
 * Chip de filtro con conteo ("Pendiente 3"). Props: label, count (opcional), selected, onClick.
 * Para una fila de chips usá un contenedor `flex gap-1.5 overflow-x-auto`.
 */
export function FilterChip({
  label,
  count,
  selected,
  onClick,
}: {
  label: string;
  count?: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-11 shrink-0 whitespace-nowrap rounded-full border-[1.5px] px-[11px] text-[13px] font-semibold transition ${
        selected ? "border-accent bg-accent/12 text-accent-deep" : "border-line2 bg-transparent text-ink"
      }`}
    >
      {count === undefined ? label : `${label} ${count}`}
    </button>
  );
}
