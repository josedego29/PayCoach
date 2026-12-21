import { useId, type ReactNode } from "react";

export const inputClass =
  "h-[52px] w-full rounded-2xl border-[1.5px] border-line2 bg-surface2 px-4 text-base text-ink placeholder:text-muted focus:border-accent";

/** Campo con etiqueta. Props: label, children(id) → el control recibe el id para el `htmlFor`; hint opcional. */
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
