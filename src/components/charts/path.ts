export interface Pt {
  x: number;
  y: number;
}

/** Curva suave (Catmull-Rom → Bézier) que pasa por todos los puntos. */
export function smoothPath(pts: Pt[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
  }
  return d;
}

/** Escala valores a coordenadas dentro de un rectángulo. Si todos son iguales, los centra. */
export function scalePoints(
  values: number[],
  box: { left: number; right: number; top: number; bottom: number },
): Pt[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const n = values.length;
  return values.map((v, i) => ({
    x: n === 1 ? (box.left + box.right) / 2 : box.left + ((box.right - box.left) * i) / (n - 1),
    y: span === 0 ? (box.top + box.bottom) / 2 : box.bottom - ((v - min) / span) * (box.bottom - box.top),
  }));
}

/** Igual que smoothPath pero devuelve un trazo "M … C …" por segmento (para estilizar el último aparte). */
export function smoothSegments(pts: Pt[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const f = (n: number) => n.toFixed(2);
    out.push(
      `M${f(p1.x)},${f(p1.y)} C${f(p1.x + (p2.x - p0.x) / 6)},${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)},${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)},${f(p2.y)}`,
    );
  }
  return out;
}
