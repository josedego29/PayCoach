"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconClose } from "./icons";

/** Hoja inferior modal del coach. Props: title, onClose, children. Se cierra con Escape o tocando fuera. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-[rgba(7,21,28,0.4)]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="anim-sheet mx-auto flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[28px] border-t border-line bg-bg shadow-float px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-ink"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="min-w-0 font-display text-xl font-semibold">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}
