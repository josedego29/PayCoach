"use client";

import { useRouter } from "next/navigation";
import type { PaymentMethod } from "@/lib/domain/types";
import { formatDate, METHOD_LABEL } from "@/lib/format";
import {
  getClientSettings,
  getExerciseVideoForClient,
  getLibraryExercise,
  listMeasurements,
  listRoutines,
  setActiveClientToken,
  updateClientSettings,
} from "@/lib/services";
import type { ClientPortalView } from "@/lib/services";
import { LineChart } from "@/components/charts/LineChart";
import { shortDay } from "@/components/charts/labels";
import { errorMessage } from "@/components/run-action";
import { MuscleIcon } from "@/components/MuscleIcon";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { showToast } from "@/components/toast";
import { weekdayAbbr } from "./dates";

const card = "rounded-3xl border border-line bg-surface";
const kg = new Intl.NumberFormat("es-CR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num1 = new Intl.NumberFormat("es-CR", { maximumFractionDigits: 1 });

export function Routines({ token }: { token: string }) {
  const routines = listRoutines(token);
  return (
    <section aria-labelledby="sec-rut" className="space-y-4">
      <h2 id="sec-rut" className="text-xl font-bold">
        Rutinas
      </h2>
      {routines.length === 0 && (
        <p className="text-sm text-muted">
          Tu entrenador todavía no te asignó rutinas. Cuando lo haga, las vas a ver acá con cada ejercicio explicado.
        </p>
      )}
      {routines.map((r) => (
        <article key={r.id} className={`${card} p-5`}>
          <h3 className="text-lg font-semibold">{r.name}</h3>
          <p className="mt-1 flex flex-wrap gap-1.5">
            {r.weekdays.map((d) => (
              <span key={d} className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold capitalize text-accent">
                {weekdayAbbr(d)}
              </span>
            ))}
          </p>
          <ul className="mt-4 divide-y divide-line">
            {r.exercises.map((e, i) => {
              const lib = e.exerciseId ? getLibraryExercise(e.exerciseId) : null;
              const video = e.exerciseId ? getExerciseVideoForClient(token, e.exerciseId) : null;
              return (
                <li key={`${e.name}-${i}`} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-3">
                    {lib && (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
                        <MuscleIcon muscle={lib.muscle} category={lib.category} />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">{e.name}</span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-teal">{e.prescription}</span>
                      </div>
                      {e.note && <p className="mt-0.5 text-xs text-muted">Nota del coach: {e.note}</p>}
                      {lib && (lib.instructions.length > 0 || video) && (
                        <details className="mt-1">
                          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-accent">
                            Cómo hacerlo
                          </summary>
                          {video && (
                            <div className="pb-3">
                              <YouTubeEmbed video={video} exerciseName={e.name} />
                            </div>
                          )}
                          <ol className="list-decimal space-y-1.5 pb-2 pl-5 text-sm">
                            {lib.instructions.map((step, k) => (
                              <li key={k}>{step}</li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </article>
      ))}
    </section>
  );
}

export function Measures({ token }: { token: string }) {
  const list = listMeasurements(token);
  const first = list[0];
  const last = list[list.length - 1];
  const delta = first && last ? Math.round((last.weightKg - first.weightKg) * 10) / 10 : 0;
  return (
    <section aria-labelledby="sec-med" className="space-y-4">
      <h2 id="sec-med" className="text-xl font-bold">
        Medidas
      </h2>
      {!last || !first ? (
        <p className="text-sm text-muted">Todavía no hay medidas registradas.</p>
      ) : (
        <>
          <div className={`${card} p-5`}>
            <p className="text-sm text-muted">Peso actual</p>
            <p className="mt-1 text-4xl font-bold tabular-nums">{kg.format(last.weightKg)} kg</p>
            {list.length > 1 && (
              <p className={`mt-2 text-sm font-semibold ${delta <= 0 ? "text-pos" : "text-warn"}`}>
                {delta === 0 ? "Sin cambio" : `${delta < 0 ? "−" : "+"}${kg.format(Math.abs(delta))} kg`}{" "}
                <span className="font-normal text-muted">desde el {formatDate(first.date)}</span>
              </p>
            )}
            {list.length > 1 && (
              <div className="mt-4">
                <LineChart
                  height={150}
                  points={list.map((m) => ({ label: shortDay(m.date), value: m.weightKg, text: `${kg.format(m.weightKg)} kg` }))}
                  ariaLabel={`Peso en kilos: ${list.map((m) => `${shortDay(m.date)} ${kg.format(m.weightKg)}`).join(", ")}`}
                />
              </div>
            )}
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {[...list].reverse().map((m) => (
              <li key={m.id} className="px-4 py-3 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{formatDate(m.date)}</span>
                  <span className="font-semibold tabular-nums">{kg.format(m.weightKg)} kg</span>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  Grasa: {m.bodyFatPct === null ? "—" : `${num1.format(m.bodyFatPct)} %`} · Cintura:{" "}
                  {m.waistCm === null ? "—" : `${num1.format(m.waistCm)} cm`}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center justify-between gap-4 px-4 py-3 text-left"
    >
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-accent" : "bg-edge"}`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-bg transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
      </span>
    </button>
  );
}

export function Settings({ view, token }: { view: ClientPortalView; token: string }) {
  const router = useRouter();
  const settings = getClientSettings(token);
  const allowed: PaymentMethod[] = view.trainer.tier === "paid" ? ["card", "sinpe_gateway", "sinpe_manual"] : ["sinpe_manual"];

  function save(patch: Parameters<typeof updateClientSettings>[1]) {
    try {
      updateClientSettings(token, patch);
      showToast("Ajustes guardados");
    } catch (e) {
      showToast(errorMessage(e), "info");
    }
  }

  return (
    <section aria-labelledby="sec-aj" className="space-y-4">
      <h2 id="sec-aj" className="text-xl font-bold">
        Ajustes
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        <Switch
          checked={settings.paymentReminders}
          onChange={(v) => save({ paymentReminders: v })}
          label="Recordatorios de pago"
          hint="Te avisamos por WhatsApp antes de que venza."
        />
        <Switch
          checked={settings.sessionReminders}
          onChange={(v) => save({ sessionReminders: v })}
          label="Recordatorios de sesión"
          hint="Un aviso el día antes de cada sesión."
        />
      </div>
      <div className={`${card} p-4`}>
        <label htmlFor="pref-method" className="block text-sm font-medium">
          Método de pago preferido
        </label>
        <select
          id="pref-method"
          value={settings.preferredMethod}
          onChange={(e) => save({ preferredMethod: e.target.value as PaymentMethod })}
          className="mt-2 block min-h-11 w-full rounded-xl border border-edge bg-surface2 px-3 py-2 text-ink"
        >
          {allowed.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        onClick={() => {
          setActiveClientToken(null);
          router.push("/");
        }}
        className="min-h-12 w-full rounded-2xl border border-neg/50 px-4 text-base font-semibold text-neg hover:bg-neg/10"
      >
        Salir
      </button>
    </section>
  );
}
