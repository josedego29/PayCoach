/**
 * Barra de N segmentos (progreso del paquete y racha). Props: total, filled (asistidas),
 * className. Cada segmento mide 12 px de alto; con más de 20 segmentos se vuelve más delgado.
 */
export function Segments({ total, filled, className = "" }: { total: number; filled: number; className?: string }) {
  const n = Math.max(0, Math.min(total, 60));
  const done = Math.max(0, Math.min(filled, n));
  return (
    <div
      role="img"
      aria-label={`${done} de ${n} sesiones`}
      className={`flex ${n > 20 ? "gap-0.5" : "gap-1"} ${className}`}
    >
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-3 flex-1 rounded-md ${i < done ? "bg-accent" : "bg-track"}`} />
      ))}
    </div>
  );
}
