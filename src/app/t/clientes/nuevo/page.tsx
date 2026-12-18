import type { Metadata } from "next";
import { FREE_TIER_CLIENT_LIMIT } from "@/lib/domain/types";
import { listClients, listPlans } from "@/lib/services";
import { requireTrainer } from "../../../_lib/session";
import { NewClientForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nuevo cliente" };

export default async function NewClientPage() {
  const trainer = await requireTrainer();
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
        <NewClientForm plans={plans.map((p) => ({ id: p.id, label: p.name }))} free={free} />
      )}
    </div>
  );
}
