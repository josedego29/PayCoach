import Link from "next/link";
import type { ReactNode } from "react";

/** Título de sección (20 px, Space Grotesk) con conteo en círculo y acción opcional. Props: title, count?, right?, className. */
export function SectionHeader({
  title,
  count,
  right,
  className = "mt-7",
}: {
  title: string;
  count?: number;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex min-h-11 items-center justify-between gap-3 ${className}`}>
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      {right ??
        (count !== undefined && (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-avatar text-sm font-bold text-accent-deep">{count}</span>
        ))}
    </div>
  );
}

/** Mensaje corto para secciones sin elementos (la estructura no se oculta). */
export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line2 px-4 py-4 text-sm text-muted">{children}</p>;
}

/** Aviso discreto "Datos de ejemplo" para pantallas con cifras. */
export function SampleNote({ className = "mt-6" }: { className?: string }) {
  return <p className={`text-center text-xs text-muted ${className}`}>Datos de ejemplo</p>;
}

/** Barra fija inferior para el botón principal de una pantalla sin barra de navegación. Props: children. Dejá un espaciador de h-24 al final del contenido. */
export function FixedBar({ children, aboveNav = false }: { children: ReactNode; aboveNav?: boolean }) {
  return (
    <div
      className={`fixed inset-x-0 z-20 mx-auto max-w-md border-t border-line bg-bg px-5 pt-3 ${
        aboveNav ? "bottom-[calc(72px+env(safe-area-inset-bottom))] pb-3" : "bottom-0 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      }`}
    >
      {children}
    </div>
  );
}

/** Estado vacío de pantalla completa con botón para volver. Props: title, text?, href, label. */
export function MissingState({ title, text, href, label }: { title: string; text?: string; href: string; label: string }) {
  return (
    <div className="mt-16 flex flex-col items-center gap-3 text-center">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      {text && <p className="text-sm text-muted">{text}</p>}
      <Link prefetch={false} href={href} className="mt-2 inline-flex h-11 items-center rounded-xl border-[1.5px] border-line2 px-4 text-sm font-semibold">
        {label}
      </Link>
    </div>
  );
}
