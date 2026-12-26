/** "Valeria Mora" → "VM"; "Andrés" → "A". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const second = parts.length > 1 ? (parts[1][0] ?? "") : "";
  return (first + second).toUpperCase();
}

/** Círculo con las iniciales de `name`. Props: name, size en px (44 por defecto), className. */
export function Avatar({ name, size = 44, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      className={`flex shrink-0 items-center justify-center rounded-full bg-avatar font-semibold text-accent-deep ${className}`}
    >
      {initials(name)}
    </span>
  );
}
