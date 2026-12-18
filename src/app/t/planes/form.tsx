"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { errorMessage } from "@/components/run-action";
import { useRequiredTrainer } from "@/components/useDemo";
import type { PlanKind } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import { createPlan, listPlans } from "@/lib/services";

const input = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export function Plans() {
  const { trainer } = useRequiredTrainer();
  const [kind, setKind] = useState("monthly");
  if (!trainer) return null;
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
        <ActionForm
          className="mt-3 space-y-4"
          action={(fd) => {
            const values = {
              name: str(fd, "name"),
              kind: str(fd, "kind") || "monthly",
              priceCRC: str(fd, "priceCRC"),
              sessionCount: str(fd, "sessionCount"),
            };
            try {
              createPlan(trainer.id, {
                name: values.name,
                kind: values.kind as PlanKind,
                priceCRC: Number(values.priceCRC.replace(/[\s.,₡]/g, "")),
                sessionCount: values.kind === "sessions" ? Number(values.sessionCount) : null,
              });
            } catch (e) {
              return { error: errorMessage(e), values };
            }
            setKind("monthly");
            return { ok: "Plan creado", values: { kind: "monthly" } };
          }}
        >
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
      </section>
    </div>
  );
}
