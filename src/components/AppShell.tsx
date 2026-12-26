"use client";

import { usePathname } from "next/navigation";
import { BottomNav } from "./BottomNav";
import { Fab } from "./Fab";

// Pantallas que, en el diseño, no llevan barra inferior (rutas sin basePath, sin "/" final).
const NO_NAV: Record<"coach" | "cliente", string[]> = {
  coach: ["/t/notificaciones", "/t/favoritas", "/t/rutina", "/t/biblioteca", "/t/clientes/nuevo", "/t/ajustes/paquetes", "/t/ajustes/mensajes", "/t/ajustes/personalizacion", "/t/ajustes/membresia"],
  cliente: ["/c/agendar", "/c/paquete"],
};

/**
 * Marco de pantalla de teléfono: aplica el tema (`data-theme`), centra el contenido a 448 px
 * máx., deja espacio para la barra inferior y monta BottomNav (+ Fab del cliente) en las
 * pantallas que la llevan. Se usa una vez en `app/t/layout.tsx` (theme="coach") y
 * `app/c/layout.tsx` (theme="cliente"). Props: theme, nav (fuerza mostrar/ocultar la barra;
 * por defecto según la ruta), children (el contenido va con padding horizontal de 20 px).
 */
export function AppShell({
  theme,
  nav,
  children,
}: {
  theme: "coach" | "cliente";
  nav?: boolean;
  children: React.ReactNode;
}) {
  const pathname = (usePathname() ?? "/").replace(/\/+$/, "") || "/";
  const showNav = nav ?? !NO_NAV[theme].some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <div data-theme={theme} className="min-h-dvh w-full bg-bg text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
        <div
          className={`flex flex-1 flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] ${
            showNav
              ? theme === "cliente"
                ? "pb-[calc(6.5rem+env(safe-area-inset-bottom))]"
                : "pb-[calc(6rem+env(safe-area-inset-bottom))]"
              : "pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
          }`}
        >
          {children}
        </div>
        {showNav && <BottomNav role={theme} />}
        {showNav && theme === "cliente" && <Fab />}
      </div>
    </div>
  );
}
