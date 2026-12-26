"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { IconCalendar, IconCard, IconPlus } from "./icons";

/**
 * Botón flotante "+" del cliente (56 px). Al tocarlo gira 45° y abre dos acciones:
 * "Agendar sesión" (/c/agendar/) y "Pagar o renovar" (/c/paquete/). Se cierra con Escape,
 * al tocar fuera o al navegar. Sin props; la monta AppShell en las pantallas con barra.
 * Color: variables CSS --fab-bg y --fab-ink (por defecto el acento del tema).
 */
export function Fab() {
  const pathname = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenAt(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const action =
    "flex h-12 items-center gap-2 rounded-3xl border-[1.5px] border-line2 bg-surface px-[18px] text-[15px] font-semibold text-ink shadow-float";

  return (
    <>
      {open && <div className="fixed inset-0 z-30" aria-hidden="true" onClick={() => setOpenAt(null)} />}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md justify-end px-5">
        <div className="pointer-events-auto flex flex-col items-end gap-2.5">
          {open && (
            <div className="anim-fade flex flex-col items-end gap-2.5">
              <Link prefetch={false} href="/c/agendar/" className={action}>
                <IconCalendar className="h-5 w-5 text-accent-ink" />
                Agendar sesión
              </Link>
              <Link prefetch={false} href="/c/paquete/" className={action}>
                <IconCard className="h-5 w-5 text-accent-ink" />
                Pagar o renovar
              </Link>
            </div>
          )}
          <button
            type="button"
            aria-label="Agendar o pagar"
            aria-expanded={open}
            onClick={() => setOpenAt(open ? null : pathname)}
            className={`flex h-14 w-14 items-center justify-center rounded-full [background:var(--fab-bg,var(--accent))] [color:var(--fab-ink,var(--on-accent))] [box-shadow:var(--fab-shadow,var(--shadow-float))] transition-transform duration-200 ${
              open ? "rotate-45" : ""
            }`}
          >
            <IconPlus className="h-[26px] w-[26px] [stroke-width:2.6]" />
          </button>
        </div>
      </div>
    </>
  );
}
