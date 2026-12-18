import type { NextConfig } from "next";

// Versión estática: todo corre en el navegador, sin servidor. Se aloja en cualquier hosting
// estático. BASE_PATH es la subruta donde se publica (p. ej. "/PayCoach" en GitHub Pages);
// vacía para un dominio propio o Vercel.
const basePath = process.env.BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
