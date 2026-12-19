"use client";

import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { errorMessage } from "@/components/run-action";
import { submitManualSinpe } from "@/lib/services";

export function SinpeForm({ token }: { token: string }) {
  return (
    <ActionForm
      className="mt-3 space-y-2"
      action={(fd) => {
        const reference = String(fd.get("reference") ?? "").trim();
        try {
          submitManualSinpe(token, reference);
        } catch (e) {
          return { error: errorMessage(e), values: { reference } };
        }
        return { ok: "Listo: tu entrenador va a confirmar el pago" };
      }}
    >
      {(s) => (
        <>
          <label className="block text-sm font-medium text-ink">
            Número de referencia
            <input
              name="reference"
              required
              minLength={6}
              maxLength={30}
              defaultValue={s.values?.reference}
              autoComplete="off"
              className="mt-1 block min-h-11 w-full rounded-xl border border-edge bg-surface2 px-3 py-2"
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
