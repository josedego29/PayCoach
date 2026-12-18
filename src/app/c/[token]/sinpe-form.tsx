"use client";

import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { submitSinpeAction } from "./actions";

export function SinpeForm({ token }: { token: string }) {
  return (
    <ActionForm action={submitSinpeAction} className="mt-3 space-y-2">
      {(s) => (
        <>
          <input type="hidden" name="token" value={token} />
          <label className="block text-sm font-medium">
            Número de referencia
            <input
              name="reference"
              required
              minLength={6}
              maxLength={30}
              defaultValue={s.values?.reference}
              autoComplete="off"
              className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <SubmitButton full variant="secondary">
            Ya pagué, enviar referencia
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
