"use client";

import { ActionForm, SubmitButton, type ActionState } from "./ActionForm";

/** Botón que corre una acción local y muestra debajo el error o la confirmación. */
export function ActionButton({
  run,
  label,
  variant = "primary",
  full = false,
  className,
}: {
  run: () => ActionState | Promise<ActionState>;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  full?: boolean;
  className?: string;
}) {
  return (
    <ActionForm action={() => run()}>
      <SubmitButton variant={variant} full={full} className={className}>
        {label}
      </SubmitButton>
    </ActionForm>
  );
}
