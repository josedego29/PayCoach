import Link from "next/link";
import type { ReactNode } from "react";
import { IconChevron } from "./icons";

/**
 * Fila de lista (64 px mín., separador arriba salvo la primera). Props: icon (nodo, p. ej.
 * <IconBell className="h-[22px] w-[22px]" />), title, subtitle, value (texto o nodo a la
 * derecha, p. ej. una StatusPill o un conteo), href (ruta sin basePath) u onClick, chevron
 * (default true si hay href/onClick), danger (título en coral), first (sin separador arriba).
 */
export function ListRow({
  icon,
  title,
  subtitle,
  value,
  href,
  onClick,
  chevron,
  danger = false,
  first = false,
  badge,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  value?: ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  danger?: boolean;
  first?: boolean;
  /** Etiqueta debajo del texto (p. ej. una StatusPill). */
  badge?: ReactNode;
}) {
  const interactive = Boolean(href || onClick);
  const showChevron = chevron ?? interactive;
  const cls = `flex min-h-16 w-full items-center gap-3.5 text-left ${first ? "" : "border-t border-line"}`;
  const body = (
    <>
      {icon && <span className={`flex shrink-0 items-center ${danger ? "text-neg" : "text-accent-ink"}`}>{icon}</span>}
      <span className="min-w-0 flex-1 py-2">
        <span className={`block text-base font-semibold ${danger ? "text-neg" : "text-ink"}`}>{title}</span>
        {subtitle && <span className="block text-[13px] leading-[18px] text-muted">{subtitle}</span>}
        {badge && <span className="mt-1 block">{badge}</span>}
      </span>
      {value !== undefined &&
        (typeof value === "string" || typeof value === "number" ? (
          <span className="shrink-0 font-display text-base font-semibold text-ink">{value}</span>
        ) : (
          <span className="shrink-0">{value}</span>
        ))}
      {showChevron && <IconChevron className="h-5 w-5 shrink-0 text-muted" />}
    </>
  );
  if (href) {
    return (
      <Link prefetch={false} href={href} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}
