import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "outline" | "danger" | "ghost";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:brightness-105",
  outline: "border-[1.5px] border-line2 bg-transparent text-ink hover:bg-surface",
  danger: "border-[1.5px] border-neg/50 bg-transparent text-neg hover:bg-neg/10",
  ghost: "bg-transparent text-neg hover:bg-neg/10",
};

/** Clases de un botón de Flexivo, por si se necesita aplicar a otro elemento. */
export function buttonClass({
  variant = "primary",
  size = "md",
  full = false,
  className = "",
}: { variant?: ButtonVariant; size?: "md" | "sm"; full?: boolean; className?: string } = {}): string {
  const dims = size === "md" ? "h-[52px] rounded-2xl px-5 text-base" : "h-11 rounded-xl px-4 text-sm";
  return `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${dims} ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`;
}

type Common = {
  /** primary (acento), outline (contorno), danger (coral con contorno), ghost (texto coral, sin fondo). */
  variant?: ButtonVariant;
  /** md = 52 px (acciones principales), sm = 44 px (acciones en filas y encabezados). */
  size?: "md" | "sm";
  /** Ocupa todo el ancho. */
  full?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Botón. Con `href` se vuelve un enlace de Next (ruta sin basePath, p. ej. "/c/agendar/").
 * Sin `href` es un <button type="button"> (usá type="submit" para formularios).
 */
export function Button(
  props: Common &
    (
      | ({ href: string } & { onClick?: undefined; disabled?: undefined; type?: undefined })
      | ({ href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">)
    ),
) {
  const { variant, size, full, className, children, ...rest } = props;
  const cls = buttonClass({ variant, size, full, className });
  if (typeof rest.href === "string") {
    return (
      <Link prefetch={false} href={rest.href} className={cls}>
        {children}
      </Link>
    );
  }
  const { href, type, ...btn } = rest;
  void href;
  return (
    <button type={type ?? "button"} className={cls} {...btn}>
      {children}
    </button>
  );
}
