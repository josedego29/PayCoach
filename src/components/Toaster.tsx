"use client";

import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, getToast, subscribeToast } from "./toast";

const TONES = {
  success: "bg-emerald-700 text-white",
  info: "bg-slate-800 text-white",
} as const;

/** Aviso global liviano: se monta una vez en el layout raíz. */
export function Toaster() {
  const toast = useSyncExternalStore(subscribeToast, getToast, () => null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismissToast, 3000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
    >
      {toast && (
        <p key={toast.id} className={`pointer-events-auto max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${TONES[toast.tone]}`}>
          {toast.text}
        </p>
      )}
    </div>
  );
}
