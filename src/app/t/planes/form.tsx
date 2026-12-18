"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { createPlanAction } from "../actions";

const input = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";

export function NewPlanForm() {
  const [kind, setKind] = useState("monthly");
  return (
    <ActionForm action={createPlanAction} className="mt-3 space-y-4">
      {(s) => (
        <>
          <label className="block text-sm font-medium">
            Nombre
            <input name="name" required defaultValue={s.values?.name} className={input} autoComplete="off" />
          </label>
          <label className="block text-sm font-medium">
            Tipo
            <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={input}>
              <option value="monthly">Mensualidad</option>
              <option value="sessions">Paquete de sesiones</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Precio (colones)
            <input
              name="priceCRC"
              required
              inputMode="numeric"
              placeholder="35000"
              defaultValue={s.values?.priceCRC}
              className={input}
            />
          </label>
          {kind === "sessions" && (
            <label className="block text-sm font-medium">
              Cantidad de sesiones
              <input
                name="sessionCount"
                required
                type="number"
                min={1}
                defaultValue={s.values?.sessionCount}
                className={input}
              />
            </label>
          )}
          <SubmitButton full>Crear plan</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
