"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import type { Trainer } from "@/lib/domain/types";
import { getActiveTrainerId, getStoreVersion, getTrainer, subscribe } from "@/lib/services";

const noopSubscribe = () => () => {};

/**
 * Se suscribe al estado local del demo (se vuelve a renderizar en cada mutación) y avisa si ya
 * se montó en el navegador. En el prerender no hay localStorage: antes de montar no se muestran datos.
 */
export function useDemo(): { mounted: boolean; version: number } {
  const version = useSyncExternalStore(subscribe, getStoreVersion, () => 0);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return { mounted, version };
}

/** Entrenador activo en este teléfono (null antes de montar o si no eligió uno). */
export function useTrainer(): { mounted: boolean; trainer: Trainer | null } {
  const { mounted } = useDemo();
  const id = mounted ? getActiveTrainerId() : null;
  return { mounted, trainer: id ? getTrainer(id) : null };
}

/** Igual que useTrainer, pero manda a la portada si no hay entrenador activo. */
export function useRequiredTrainer(): { mounted: boolean; trainer: Trainer | null } {
  const router = useRouter();
  const state = useTrainer();
  const missing = state.mounted && !state.trainer;
  useEffect(() => {
    if (missing) router.replace("/");
  }, [missing, router]);
  return state;
}

export function Skeleton({ label = "Cargando…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="animate-pulse space-y-3 px-4 py-6">
      <div className="h-7 w-1/2 rounded bg-slate-200" />
      <div className="h-24 rounded-xl bg-slate-200" />
      <div className="h-16 rounded-xl bg-slate-200" />
    </div>
  );
}
