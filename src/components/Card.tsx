import Link from "next/link";
import type { ReactNode } from "react";

const TONES = {
  surface: "border border-line/70 bg-surface shadow-card",
  surface2: "border border-line/70 bg-surface2 shadow-card",
  /** Tarjeta destacada con borde de acento (estado de pago en el detalle del cliente). */
  accent: "border-[1.5px] border-accent bg-surface2",
  /** Borde punteado (espacios para acciones, "Te falta agendar"). */
  dashed: "border-[1.5px] border-dashed border-line2 bg-transparent",
} as const;

/**
 * Superficie. `tone`: surface | surface2 | accent | dashed. `href` la vuelve un enlace (ruta sin
 * basePath). `className` puede cambiar padding o radio (por defecto p-4 y rounded-[20px]).
 */
export function Card({
  tone = "surface",
  href,
  className = "",
  children,
}: {
  tone?: keyof typeof TONES;
  href?: string;
  className?: string;
  children: ReactNode;
}) {
  const cls = `block rounded-[20px] p-4 ${TONES[tone]} ${className}`;
  if (href) {
    return (
      <Link prefetch={false} href={href} className={cls}>
        {children}
      </Link>
    );
  }
  return <div className={cls}>{children}</div>;
}
