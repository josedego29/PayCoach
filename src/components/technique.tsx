import { TECHNIQUES, type Technique } from "@/lib/domain/types";

/** Tipos que unen ejercicios consecutivos con la misma letra. */
export const GROUPED_TECHNIQUES: Technique[] = ["superserie", "biserie", "triserie", "circuito"];
export const isGrouped = (t: Technique | undefined): boolean => GROUPED_TECHNIQUES.includes(t ?? "serie");

export const GROUP_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

/** Color de la barra lateral según la letra del grupo. */
export function groupColor(group: string): string {
  const colors = ["#0fa3a0", "#0b3a46", "#9a6a00", "#c2413b"];
  return colors[Math.max(0, GROUP_LETTERS.indexOf(group as (typeof GROUP_LETTERS)[number])) % colors.length];
}

/** Parte la lista en tramos: los agrupados consecutivos con igual tipo y letra van juntos. */
export function groupRuns<T>(items: T[], get: (item: T) => { technique?: Technique; group?: string | null }): { technique: Technique; group: string | null; start: number; items: T[] }[] {
  const runs: { technique: Technique; group: string | null; start: number; items: T[] }[] = [];
  items.forEach((item, i) => {
    const g = get(item);
    const technique = g.technique ?? "serie";
    const group = isGrouped(technique) ? (g.group ?? "A") : null;
    const last = runs[runs.length - 1];
    if (group !== null && last && last.technique === technique && last.group === group) last.items.push(item);
    else runs.push({ technique, group, start: i, items: [item] });
  });
  return runs;
}

/** Chip con el tipo de ejecución ("Superserie A"). */
export function TechniqueChip({ technique, group }: { technique: Technique; group?: string | null }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-accent/12 px-2.5 text-xs font-semibold text-accent-deep">
      {TECHNIQUES[technique].label}
      {group ? ` ${group}` : ""}
    </span>
  );
}

/** Chips de los tipos especiales (no "Series") que usa una lista de ejercicios, sin repetir. */
export function TechniqueChips({ exercises, className = "" }: { exercises: { technique?: Technique }[]; className?: string }) {
  const used = [...new Set(exercises.map((e) => e.technique ?? "serie"))].filter((t) => t !== "serie");
  if (used.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {used.map((t) => (
        <TechniqueChip key={t} technique={t} />
      ))}
    </div>
  );
}
