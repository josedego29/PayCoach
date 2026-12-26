"use client";

/** Interruptor (switch). Props: checked, onChange(next), label (accesible, obligatorio), disabled. Zona táctil 56×44. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-14 shrink-0 items-center justify-end disabled:opacity-50"
    >
      <span
        className={`flex h-8 w-[52px] items-center rounded-2xl p-[3px] transition-colors ${
          checked ? "justify-end bg-accent" : "justify-start bg-track"
        }`}
      >
        <span className="h-[26px] w-[26px] rounded-full bg-white shadow-[0_1px_4px_rgba(7,21,28,0.25)]" />
      </span>
    </button>
  );
}
