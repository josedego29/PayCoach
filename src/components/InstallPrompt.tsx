"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const noopSubscribe = () => () => {};

/** Datos del dispositivo; solo existen en el navegador (en el prerender devuelve null). */
function readEnv(): string {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return `${standalone ? "s" : "b"}${ios ? "i" : "o"}`;
}

export function InstallPrompt({ className = "" }: { className?: string }) {
  const env = useSyncExternalStore(noopSubscribe, readEnv, () => "");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!env || env.startsWith("s") || installed) return null;

  const box = `rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950 ${className}`;

  if (deferred) {
    return (
      <div className={box}>
        <p className="font-semibold">Usala como una app</p>
        <p className="mt-1 text-teal-900">Agregala a tu pantalla de inicio: abre rápido y funciona sin señal.</p>
        <button
          type="button"
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferred(null);
          }}
          className="mt-3 min-h-11 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          Instalar app
        </button>
      </div>
    );
  }

  if (env.endsWith("i")) {
    return (
      <div className={box}>
        <p className="font-semibold">Usala como una app</p>
        <p className="mt-1 text-teal-900">Para instalarla: tocá Compartir y después Agregar a inicio.</p>
      </div>
    );
  }

  return null;
}
