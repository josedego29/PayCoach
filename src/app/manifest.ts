import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/format";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flexivo",
    short_name: "Flexivo",
    description: "Cobrá tus paquetes de sesiones, validá asistencias y mantené motivados a tus clientes (demo).",
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    background_color: "#07151C",
    theme_color: "#07151C",
    lang: "es-CR",
    icons: [
      { src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
