import Link from "next/link";
import type { ReactNode } from "react";
import { groupRuns } from "@/components/technique";
import { TECHNIQUES, type Technique } from "@/lib/domain/types";

// Lenguaje visual de rutinas, compartido entre el cliente y el coach.

export const ROUTINE_CARD = "rounded-[20px] border border-line bg-bg shadow-[0_4px_16px_rgba(11,58,70,0.08)]";

/** Chip con el tipo de ejecución. */
export function TypeChip({ label }: { label: string }) {
  return <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent-ink">{label}</span>;
}

/** "4 × 8 · 90 s". */
export function RoutineLine({ sets, reps, restSec }: { sets: number | string; reps: string; restSec: number | null }) {
  return (
    <p className="font-display text-base font-semibold">
      {sets} × {reps}
      {restSec !== null && <span className="text-muted"> · {restSec} s</span>}
    </p>
  );
}

/** Tarjeta de ejercicio numerada. `children` va debajo del encabezado. */
export function ExerciseCard({
  as: Tag = "li",
  number,
  name,
  subtitle,
  line,
  chip,
  note,
  children,
}: {
  as?: "li" | "div";
  number: string;
  name: string;
  subtitle?: string;
  line?: { sets: number | string; reps: string; restSec: number | null };
  /** Tipo de ejecución; null dentro de un grupo (ya lo dice el encabezado). */
  chip?: string | null;
  note?: string | null;
  children?: ReactNode;
}) {
  return (
    <Tag className={`${ROUTINE_CARD} p-4`}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface2 font-display text-sm font-bold text-accent-ink">
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-semibold leading-6">{name}</p>
          {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
          {(line || chip) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {line && <RoutineLine {...line} />}
              {chip && <TypeChip label={chip} />}
            </div>
          )}
          {note && <p className="mt-1 text-sm text-muted">Nota: {note}</p>}
        </div>
      </div>
      {children}
    </Tag>
  );
}

export type RoutineAction = {
  label: string;
  icon: ReactNode;
  /** Nombre accesible si difiere del texto visible. */
  ariaLabel?: string;
  href?: string;
  onClick?: () => void;
  /** Panel abierto por esta acción. */
  expanded?: boolean;
  danger?: boolean;
  disabled?: boolean;
};

/** Fila de acciones con ícono y texto. */
export function ActionRow({ actions, className = "mt-3 border-t border-line pt-2" }: { actions: RoutineAction[]; className?: string }) {
  return (
    <div className={`flex gap-1 ${className}`}>
      {actions.map((a) => {
        const cls = `flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-xs font-semibold disabled:opacity-40 ${
          a.danger ? "text-neg" : "text-ink"
        } ${a.expanded ? "bg-surface2" : ""}`;
        const body = (
          <>
            {a.icon}
            {a.label}
          </>
        );
        return a.href ? (
          <Link key={a.label} prefetch={false} href={a.href} aria-label={a.ariaLabel} className={cls}>
            {body}
          </Link>
        ) : (
          <button
            key={a.label}
            type="button"
            aria-label={a.ariaLabel}
            aria-expanded={a.expanded}
            disabled={a.disabled}
            onClick={a.onClick}
            className={cls}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}

/** Pasos numerados de "Cómo hacerlo". */
export function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-3 space-y-3">
      {steps.length === 0 && <li className="text-sm text-muted">Todavía no hay pasos para este ejercicio.</li>}
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3 text-sm leading-5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent">{i + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** Grupo (superserie, circuito…) con barra lateral y letra. */
export function GroupBlock({
  as: Tag = "li",
  technique,
  letter,
  children,
}: {
  as?: "li" | "section";
  technique: Technique;
  letter: string;
  children: ReactNode;
}) {
  const List = Tag === "li" ? "ul" : "div";
  return (
    <Tag className="border-l-4 border-accent pl-3" aria-label={Tag === "section" ? `${TECHNIQUES[technique].label} ${letter}` : undefined}>
      <p className="mb-2 text-sm font-bold text-accent-ink">
        {TECHNIQUES[technique].label} {letter}
        <span className="block text-[13px] font-normal text-muted">{TECHNIQUES[technique].detail}</span>
      </p>
      <List className="space-y-2">{children}</List>
    </Tag>
  );
}

/** Lista de ejercicios numerados, uniendo los agrupados consecutivos. `render` debe devolver un elemento con key. */
export function ExerciseList<T extends { technique?: Technique; group?: string | null }>({
  exercises,
  render,
  className = "mt-2",
}: {
  exercises: T[];
  render: (item: T, index: number, number: string, chip: string | null) => ReactNode;
  className?: string;
}) {
  return (
    <ul className={`space-y-3 ${className}`}>
      {groupRuns(exercises, (e) => e).map((run) => {
        const cards = run.items.map((item, i) =>
          render(item, run.start + i, run.group ? `${run.group}${i + 1}` : String(run.start + i + 1), run.group ? null : TECHNIQUES[run.technique].label),
        );
        return run.group ? (
          <GroupBlock key={`g-${run.start}`} technique={run.technique} letter={run.group}>
            {cards}
          </GroupBlock>
        ) : (
          cards
        );
      })}
    </ul>
  );
}
