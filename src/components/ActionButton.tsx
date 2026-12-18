"use client";

import { ActionForm, SubmitButton, type ActionState } from "./ActionForm";

/** Botón de un solo campo oculto que muestra el error de la acción debajo. */
export function ActionButton({
  action,
  field,
  value,
  label,
  variant = "primary",
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  field: string;
  value: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
}) {
  return (
    <ActionForm action={action}>
      <input type="hidden" name={field} value={value} />
      <SubmitButton variant={variant}>{label}</SubmitButton>
    </ActionForm>
  );
}
