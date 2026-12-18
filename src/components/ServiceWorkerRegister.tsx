"use client";

import { useEffect } from "react";
import { BASE_PATH } from "@/lib/format";

/** Registra el service worker (solo en producción) para que el demo abra sin conexión. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/` })
      .catch(() => {
        /* sin service worker el demo sigue funcionando con red */
      });
  }, []);
  return null;
}
