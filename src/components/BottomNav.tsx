"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { IconCalendar, IconDumbbell, IconHome, IconPanel, IconRuler, IconSliders, IconUsers } from "./icons";

type Tab = { href: string; label: string; Icon: ComponentType<{ className?: string }>; match: (p: string) => boolean };

const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

const COACH_TABS: Tab[] = [
  { href: "/t/", label: "Panel", Icon: IconPanel, match: (p) => p === "/t" || p.startsWith("/t/notificaciones") || p.startsWith("/t/cobros") },
  { href: "/t/agenda/", label: "Agenda", Icon: IconCalendar, match: (p) => p.startsWith("/t/agenda") },
  { href: "/t/clientes/", label: "Clientes", Icon: IconUsers, match: (p) => p.startsWith("/t/cliente") || p.startsWith("/t/progreso") },
  {
    href: "/t/rutinas/",
    label: "Rutinas",
    Icon: IconDumbbell,
    match: (p) => p.startsWith("/t/rutina") || p.startsWith("/t/biblioteca") || p.startsWith("/t/favoritas"),
  },
  { href: "/t/ajustes/", label: "Ajustes", Icon: IconSliders, match: (p) => p.startsWith("/t/ajustes") || p.startsWith("/t/reporte") },
];

const CLIENT_TABS: Tab[] = [
  { href: "/c/", label: "Inicio", Icon: IconHome, match: (p) => p === "/c" },
  { href: "/c/rutinas/", label: "Rutinas", Icon: IconDumbbell, match: (p) => p.startsWith("/c/rutinas") },
  { href: "/c/medidas/", label: "Medidas", Icon: IconRuler, match: (p) => p.startsWith("/c/medidas") },
  { href: "/c/ajustes/", label: "Ajustes", Icon: IconSliders, match: (p) => p.startsWith("/c/ajustes") },
];

/**
 * Barra inferior fija. Prop: role = "coach" (Panel / Agenda / Clientes / Rutinas / Ajustes) o "cliente" (Inicio /
 * Rutinas / Medidas / Ajustes). Marca la pestaña activa según la ruta y respeta el safe-area.
 * Normalmente la monta AppShell; no hace falta usarla a mano.
 */
export function BottomNav({ role }: { role: "coach" | "cliente" }) {
  const pathname = norm(usePathname() ?? "/");
  const tabs = role === "coach" ? COACH_TABS : CLIENT_TABS;
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-nav shadow-[0_-4px_16px_rgba(7,21,28,0.04)] pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex h-[72px]">
        {tabs.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href} className="flex-1">
              <Link
                prefetch={false}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 text-xs font-semibold ${
                  active ? "text-accent-ink" : "text-muted"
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
