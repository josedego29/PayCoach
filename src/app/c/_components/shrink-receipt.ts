const MAX_SIDE = 1280;
/** Límite sobre el texto del data URL: queda holgado respecto a los 300 KB del archivo. */
const MAX_LENGTH = 300 * 1024;

/** Reduce la foto del comprobante a ≤ 1280 px y ≤ 300 KB, como data URL jpeg. */
export async function shrinkReceipt(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error("No pudimos leer esa imagen. Probá con otra.");
    });
    for (let side = MAX_SIDE; side >= 480; side = Math.round(side * 0.8)) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const data = canvas.toDataURL("image/jpeg", quality);
        if (data.length <= MAX_LENGTH) return data;
      }
    }
    throw new Error("Esa imagen pesa demasiado. Probá con otra.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
