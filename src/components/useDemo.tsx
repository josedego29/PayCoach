"use client";

import { useEffect, useReducer, useSyncExternalStore } from "react";
import { getDemoTrainerId, getStoreVersion, now, subscribe } from "@/lib/services";

const noopSubscribe = () => () => {};

/**
 * Se suscribe al estado local de la demo: la pantalla se vuelve a renderizar en cada mutación.
 * Devuelve `mounted` (false en el prerender y durante la hidratación: no leer datos hasta que
 * sea true, en el export estático no hay localStorage) y `version` del estado.
 * `useStore` es un alias.
 */
export function useDemo(): { mounted: boolean; version: number } {
  const version = useSyncExternalStore(subscribe, getStoreVersion, () => 0);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return { mounted, version };
}
export const useStore = useDemo;

/** Id del coach de la demo (Andrés), o null antes de montar. */
export function useTrainerId(): { mounted: boolean; trainerId: string | null } {
  const { mounted } = useDemo();
  return { mounted, trainerId: mounted ? getDemoTrainerId() : null };
}

/**
 * Reloj en vivo de la demo: devuelve la hora actual (con desfase y hora congelada de la demo),
 * o null antes de montar. Se vuelve a renderizar cada 30 s y en cada cambio del estado.
 */
export function useNow(): Date | null {
  const { mounted } = useDemo();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(bump, 30_000);
    return () => clearInterval(id);
  }, []);
  return mounted ? now() : null;
}

/** Marcador de carga para pantallas que esperan `mounted`. */
export function Skeleton({ label = "Cargando…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="animate-pulse space-y-3 px-5 py-6">
      <div className="h-8 w-1/2 rounded-lg bg-surface" />
      <div className="h-24 rounded-2xl bg-surface" />
      <div className="h-16 rounded-2xl bg-surface" />
    </div>
  );
}
