"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { showToast } from "./toast";

export type ActionState = {
  error?: string;
  ok?: string;
  /** Valores enviados, para no perder lo escrito cuando hay error. */
  values?: Record<string, string>;
};

type Action = (formData: FormData) => ActionState | void | Promise<ActionState | void>;

export function ActionForm({
  action,
  children,
  className,
}: {
  action: Action;
  children: React.ReactNode | ((state: ActionState) => React.ReactNode);
  className?: string;
}) {
  const [state, setState] = useState<ActionState>({});
  async function formAction(fd: FormData) {
    const next = (await action(fd)) ?? {};
    if (next.ok) showToast(next.ok);
    setState(next.ok ? { ...next, ok: undefined } : next);
  }
  return (
    <form action={formAction} className={className}>
      {typeof children === "function" ? children(state) : children}
      {state.error && (
        <p role="alert" className="mt-2 rounded-xl bg-neg/10 px-3 py-2 text-sm font-medium text-neg">
          {state.error}
        </p>
      )}
    </form>
  );
}

const VARIANTS = {
  primary: "bg-accent text-on-accent hover:brightness-105",
  secondary: "border-[1.5px] border-line2 bg-transparent text-ink hover:bg-surface",
  danger: "border border-neg/50 bg-transparent text-neg hover:bg-neg/10",
} as const;

export function SubmitButton({
  children,
  variant = "primary",
  className = "",
  full = false,
}: {
  children: React.ReactNode;
  variant?: keyof typeof VARIANTS;
  className?: string;
  full?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`}
    >
      {pending ? "Un momento…" : children}
    </button>
  );
}
