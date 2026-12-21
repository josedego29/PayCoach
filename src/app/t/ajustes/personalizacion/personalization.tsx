"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { firstName } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { IconCheck } from "@/components/icons";
import { ProLock } from "@/components/Pro";
import { tryAction } from "@/components/run-action";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { ACCENT_PRESETS, type AccentKey } from "@/lib/domain/types";
import { getBranding, getTrainer, isPro, listDemoClients, updateBranding } from "@/lib/services";

export function Personalization() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Form trainerId={trainerId} />;
}

function Form({ trainerId }: { trainerId: string }) {
  const saved = getBranding(trainerId);
  const pro = isPro(trainerId);
  const coach = firstName(getTrainer(trainerId)?.name ?? "Coach");
  const clientName = firstName(listDemoClients()[0]?.name ?? "Valeria");
  const [name, setName] = useState(saved.businessName ?? "");
  const [accent, setAccent] = useState<AccentKey>(saved.accent);
  const [welcome, setWelcome] = useState(saved.welcome ?? "");
  const hex = ACCENT_PRESETS[accent].hex;

  function submit(e: FormEvent) {
    e.preventDefault();
    tryAction(
      () => updateBranding(trainerId, { businessName: name.trim() || null, accent, welcome: welcome.trim() || null }),
      "Personalización guardada",
    );
  }

  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Personalización</h1>
      <p className="mt-1 text-sm text-muted">Así ven tus clientes la app: con tu nombre, tu color y tu bienvenida.</p>

      {!pro && (
        <ProLock feature="personalizacion" className="mt-4">
          Podés ver las opciones, pero para usarlas necesitás PRO.
        </ProLock>
      )}

      <form onSubmit={submit} className="mt-4">
        <fieldset disabled={!pro} className="flex min-w-0 flex-col gap-4 disabled:opacity-60">
          <Field label="Nombre de tu negocio" hint="De 2 a 30 caracteres. Vacío: solo tu nombre.">
            {(id) => (
              <input id={id} className={inputClass} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder={`${coach} Fit`} autoComplete="off" />
            )}
          </Field>
          <div>
            <p id="accent-label" className="mb-1.5 text-[13px] font-semibold text-muted">
              Color
            </p>
            <div role="radiogroup" aria-labelledby="accent-label" className="flex justify-between gap-1">
              {(Object.keys(ACCENT_PRESETS) as AccentKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={accent === key}
                  aria-label={ACCENT_PRESETS[key].label}
                  onClick={() => setAccent(key)}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 ${accent === key ? "border-ink" : "border-transparent"}`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full text-[#032a2e]" style={{ background: ACCENT_PRESETS[key].hex }}>
                    {accent === key && <IconCheck className="h-5 w-5 [stroke-width:2.6]" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Field label="Frase de bienvenida" hint="Máximo 80 caracteres. Opcional.">
            {(id) => (
              <input id={id} className={inputClass} maxLength={80} value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder="Hoy se entrena con ganas" autoComplete="off" />
            )}
          </Field>
        </fieldset>

        <p className="mb-1.5 mt-5 text-[13px] font-semibold text-muted">Vista previa del Inicio de tu cliente</p>
        <section
          data-theme="cliente"
          aria-label="Vista previa"
          style={{ "--accent": hex, "--accent-ink": hex } as CSSProperties}
          className="rounded-3xl border border-line bg-bg p-4 text-ink"
        >
          <p className="break-words text-sm leading-[18px] text-muted">
            Tu coach: {coach}
            {name.trim() ? ` · ${name.trim()}` : ""}
          </p>
          <p className="font-display text-[26px] font-semibold leading-8">Hola, {clientName}</p>
          {welcome.trim() && <p className="mt-1 break-words text-sm leading-5 text-muted">{welcome.trim()}</p>}
          <div aria-hidden="true" className="mt-3 rounded-2xl border border-line bg-surface p-3">
            <div className="h-2 rounded-full bg-track">
              <div className="h-2 w-3/5 rounded-full bg-accent" />
            </div>
            <div className="mt-3 flex h-10 items-center justify-center rounded-xl bg-accent text-sm font-semibold text-on-accent">Agendar sesión</div>
          </div>
        </section>

        <Button type="submit" full disabled={!pro} className="mt-4">
          Guardar
        </Button>
      </form>
    </>
  );
}
