const monthShort = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" });

/** "2026-12" → "Dic" */
export function shortMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const t = monthShort.format(new Date(Date.UTC(y, m - 1, 1))).replace(".", "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "2026-12-21" → "21 Dic" */
export function shortDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${shortMonth(`${y}-${String(m).padStart(2, "0")}`)}`;
}
