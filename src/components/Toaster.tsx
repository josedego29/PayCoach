"use client";

import { useEffect, useSyncExternalStore } from "react";
import { dismissToast, getToast, subscribeToast } from "./toast";

const TONES = {
  success: "bg-accent text-on-accent",
  info: "border border-line2 bg-surface text-ink",
} as const;

/** Aviso global liviano: se monta una vez en el layout raíz. Se usa con showToast(texto, tono). */
export function Toaster() {
  const toast = useSyncExternalStore(subscribeToast, getToast, () => null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismissToast, 3200);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]"
    >
      {toast && (
        <p
          key={toast.id}
          className={`anim-fade pointer-events-auto max-w-sm rounded-2xl px-4 py-3 text-sm font-semibold shadow-[0_8px_20px_rgba(0,0,0,0.35)] ${TONES[toast.tone]}`}
        >
          {toast.text}
        </p>
      )}
    </div>
  );
}
