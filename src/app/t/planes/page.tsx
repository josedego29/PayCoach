import type { Metadata } from "next";
import { formatCRC } from "@/lib/format";
import { listPlans } from "@/lib/services";
import { requireTrainer } from "../../_lib/session";
import { NewPlanForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Planes" };

export default async function PlansPage() {
  const trainer = await requireTrainer();
  const plans = listPlans(trainer.id);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Planes</h1>
      <ul className="space-y-2">
        {plans.map((p) => (
          <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold">{p.name}</p>
            <p className="text-sm text-slate-700">
              {formatCRC(p.priceCRC)} · {p.kind === "monthly" ? "Mensualidad" : `Paquete de ${p.sessionCount} sesiones`}
            </p>
          </li>
        ))}
        {plans.length === 0 && <li className="text-sm text-slate-600">Todavía no tenés planes.</li>}
      </ul>
      <section>
        <h2 className="text-lg font-semibold">Nuevo plan</h2>
        <NewPlanForm />
      </section>
    </div>
  );
}
