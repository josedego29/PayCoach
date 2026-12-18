"use client";

import { useState } from "react";

/** Copia el texto recibido (por ejemplo, la URL absoluta del enlace del cliente). */
export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "ok" | "error">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("ok");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
    >
      {state === "ok" ? "¡Copiado!" : state === "error" ? "No se pudo copiar" : "Copiar enlace"}
    </button>
  );
}
