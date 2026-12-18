"use client";

import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { useRequiredTrainer } from "@/components/useDemo";
import type { PaymentMethod } from "@/lib/domain/types";
import { FREE_TIER_CLIENT_LIMIT } from "@/lib/domain/types";
import { createClient, listClients, listPlans } from "@/lib/services";

const input = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export function NewClient() {
  const router = useRouter();
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const plans = listPlans(trainer.id);
  const count = listClients(trainer.id).length;
  const free = trainer.tier === "free";

  return (
    <div>
      <h1 className="text-2xl font-bold">Nuevo cliente</h1>
      {free && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Plan gratis: tenés {count} de {FREE_TIER_CLIENT_LIMIT} clientes y solo podés cobrar con SINPE manual.
          {count >= FREE_TIER_CLIENT_LIMIT && " Ya llegaste al límite."}
        </p>
      )}
      {plans.length === 0 ? (
        <p className="mt-4 text-slate-700">Primero creá un plan en la sección Planes.</p>
      ) : (
        <ActionForm
          className="mt-4 space-y-4"
          action={(fd) => {
            const values = {
              name: str(fd, "name"),
              whatsapp: str(fd, "whatsapp"),
              planId: str(fd, "planId"),
              preferredMethod: str(fd, "preferredMethod"),
            };
            let id: string;
            try {
              id = createClient(trainer.id, {
                ...values,
                preferredMethod: values.preferredMethod as PaymentMethod,
              }).id;
            } catch (e) {
              return { error: errorMessage(e), values };
            }
            showToast("Cliente agregado");
            router.push(`/t/cliente/?id=${id}`);
          }}
        >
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
                      {p.name}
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
      )}
    </div>
  );
}
