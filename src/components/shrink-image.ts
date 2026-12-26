export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

const MAX_SIDE = 256;
/** Límite sobre el texto del data URL: queda holgado respecto a los 150 KB del archivo. */
const MAX_LENGTH = 150 * 1024;

/** Reduce una imagen en el navegador a ≤ 256 px de lado y la devuelve como data URL webp (o jpeg). */
export async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error("No pudimos leer esa imagen. Probá con otra.");
    });
    for (let side = MAX_SIDE; side >= 64; side = Math.round(side * 0.75)) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.75, 0.6]) {
        let data = canvas.toDataURL("image/webp", quality);
        // Sin soporte de webp el navegador devuelve png: usamos jpeg con fondo blanco.
        if (!data.startsWith("data:image/webp")) {
          ctx.globalCompositeOperation = "destination-over";
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          data = canvas.toDataURL("image/jpeg", quality);
        }
        if (data.length <= MAX_LENGTH) return data;
      }
    }
    throw new Error("Esa imagen pesa demasiado. Probá con otra.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
