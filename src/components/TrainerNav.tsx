"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconPanel, IconReport, IconTag, IconUsers } from "./icons";

const ITEMS = [
  { href: "/t/", label: "Panel", Icon: IconPanel, match: (p: string) => p === "/t" },
  {
    href: "/t/clientes/",
    label: "Clientes",
    Icon: IconUsers,
    match: (p: string) => p.startsWith("/t/clientes") || p.startsWith("/t/cliente"),
  },
  { href: "/t/planes/", label: "Planes", Icon: IconTag, match: (p: string) => p.startsWith("/t/planes") },
  { href: "/t/reporte/", label: "Reporte", Icon: IconReport, match: (p: string) => p.startsWith("/t/reporte") },
];

function useActive() {
  const raw = usePathname() ?? "";
  // Con basePath, usePathname ya lo quita; quitamos la barra final para comparar.
  const path = raw.length > 1 ? raw.replace(/\/$/, "") : raw;
  return (match: (p: string) => boolean) => match(path);
}

/** Riel de íconos a la izquierda (desde md). */
export function TrainerRail() {
  const active = useActive();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-y-0 left-0 z-30 hidden w-[4.5rem] flex-col items-center gap-2 border-r border-line bg-surface py-6 md:flex"
    >
      {ITEMS.map(({ href, label, Icon, match }) => {
        const on = active(match);
        return (
          <Link
            key={href}
            prefetch={false}
            href={href}
            aria-label={label}
            title={label}
            aria-current={on ? "page" : undefined}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
              on ? "bg-accent/15 text-accent" : "text-muted hover:bg-white/5 hover:text-ink"
            }`}
          >
            <Icon />
          </Link>
        );
      })}
    </nav>
  );
}

/** Barra inferior de íconos con etiqueta (móvil), con safe-area. */
export function TrainerTabBar() {
  const active = useActive();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {ITEMS.map(({ href, label, Icon, match }) => {
          const on = active(match);
          return (
            <li key={href}>
              <Link
                prefetch={false}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  on ? "text-accent" : "text-muted"
                }`}
              >
                <Icon className="h-6 w-6" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
