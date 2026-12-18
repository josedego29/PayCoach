"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

export type ActionState = {
  error?: string;
  ok?: string;
  /** Valores enviados, para no perder lo escrito cuando hay error. */
  values?: Record<string, string>;
};

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export function ActionForm({
  action,
  children,
  className,
}: {
  action: Action;
  children: React.ReactNode | ((state: ActionState) => React.ReactNode);
  className?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {typeof children === "function" ? children(state) : children}
      {state.error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          {state.ok}
        </p>
      )}
    </form>
  );
}

const VARIANTS = {
  primary: "bg-teal-700 text-white hover:bg-teal-800",
  secondary: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
  danger: "border border-red-300 bg-white text-red-800 hover:bg-red-50",
} as const;

export function SubmitButton({
  children,
  variant = "primary",
  name,
  value,
  className = "",
  full = false,
}: {
  children: React.ReactNode;
  variant?: keyof typeof VARIANTS;
  name?: string;
  value?: string;
  className?: string;
  full?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`}
    >
      {pending ? "Un momento…" : children}
    </button>
  );
}
