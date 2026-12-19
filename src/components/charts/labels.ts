const monthShort = new Intl.DateTimeFormat("es-CR", { month: "short", timeZone: "UTC" });

/** "2026-12" → "dic" */
export function shortMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return monthShort.format(new Date(Date.UTC(y, m - 1, 1))).replace(".", "");
}

/** "2026-12-21" → "21 dic" */
export function shortDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${shortMonth(`${y}-${String(m).padStart(2, "0")}`)}`;
}
