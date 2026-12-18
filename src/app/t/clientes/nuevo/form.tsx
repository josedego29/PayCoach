"use client";

import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { createClientAction } from "../../actions";

const input = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";

export function NewClientForm({ plans, free }: { plans: { id: string; label: string }[]; free: boolean }) {
  return (
    <ActionForm action={createClientAction} className="mt-4 space-y-4">
      {(s) => (
        <>
          <label className="block text-sm font-medium">
            Nombre
            <input name="name" required defaultValue={s.values?.name} className={input} autoComplete="off" />
          </label>
          <label className="block text-sm font-medium">
            WhatsApp
            <input
              name="whatsapp"
              required
              type="tel"
              inputMode="tel"
              placeholder="8888-7777"
              defaultValue={s.values?.whatsapp}
              className={input}
            />
          </label>
          <label className="block text-sm font-medium">
            Plan
            <select name="planId" defaultValue={s.values?.planId} className={input}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Método preferido
            <select name="preferredMethod" defaultValue={s.values?.preferredMethod ?? "sinpe_manual"} className={input}>
              <option value="sinpe_manual">SINPE Móvil manual</option>
              {!free && <option value="card">Tarjeta</option>}
              {!free && <option value="sinpe_gateway">SINPE Móvil automático</option>}
            </select>
          </label>
          <SubmitButton full>Crear cliente</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
