"use client";

import { useState, type CSSProperties, type FormEvent } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { ChartLogo } from "@/components/ChartLogo";
import { firstName } from "@/components/dates";
import { Field, inputClass } from "@/components/Field";
import { IconCheck } from "@/components/icons";
import { errorMessage, tryAction } from "@/components/run-action";
import { shrinkImage, LOGO_TYPES } from "@/components/shrink-image";
import { showToast } from "@/components/toast";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { ACCENT_PRESETS, type AccentKey } from "@/lib/domain/types";
import { getBranding, getTrainer, listDemoClients, setCoachLogo, updateBranding } from "@/lib/services";

export function Personalization() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Form trainerId={trainerId} />;
}

function LogoPicker({ trainerId, logo, alt }: { trainerId: string; logo: string | null; alt: string }) {
  const [busy, setBusy] = useState(false);

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      showToast("Elegí una imagen PNG, JPG o WebP.", "info");
      return;
    }
    setBusy(true);
    try {
      const data = await shrinkImage(file);
      setCoachLogo(trainerId, data);
      showToast("Logo guardado");
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-4">
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-line bg-bg">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={alt} className="h-12 w-12 object-contain" />
          ) : (
            <span className="text-xs text-muted">Sin logo</span>
          )}
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold">Tu logo</p>
          <p className="text-[13px] leading-[18px] text-muted">Aparece pequeño en los gráficos. PNG, JPG o WebP.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <label className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-line2 bg-bg text-sm font-semibold focus-within:outline-2 focus-within:outline-accent-ink">
          {busy ? "Un momento…" : logo ? "Cambiar logo" : "Subir logo"}
          <input type="file" accept={LOGO_TYPES.join(",")} disabled={busy} onChange={(e) => pick(e.currentTarget)} className="sr-only" />
        </label>
        {logo && (
          <Button size="sm" variant="danger" onClick={() => tryAction(() => setCoachLogo(trainerId, null), "Logo quitado")}>
            Quitar logo
          </Button>
        )}
      </div>
    </Card>
  );
}

function Form({ trainerId }: { trainerId: string }) {
  const saved = getBranding(trainerId);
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
      <p className="mt-1 text-sm text-muted">Así ven tus clientes la app: con tu logo, tu nombre, tu color y tu bienvenida.</p>

      <LogoPicker trainerId={trainerId} logo={saved.logoDataUrl} alt={`Logo de ${saved.businessName ?? getTrainer(trainerId)?.name ?? "tu negocio"}`} />

      <form onSubmit={submit} className="mt-4">
        <div className="flex min-w-0 flex-col gap-4">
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
                  <span className="flex h-9 w-9 items-center justify-center rounded-full text-on-accent" style={{ background: ACCENT_PRESETS[key].hex }}>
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
        </div>

        <p className="mb-1.5 mt-5 text-[13px] font-semibold text-muted">Vista previa del Inicio de tu cliente</p>
        <section
          data-theme="cliente"
          aria-label="Vista previa"
          style={{ "--accent": hex, "--accent-ink": `color-mix(in srgb, ${hex} 55%, #07151c)` } as CSSProperties}
          className="rounded-3xl border border-line bg-bg p-4 text-ink"
        >
          {saved.logoDataUrl && (
            <div className="float-right">
              <ChartLogo src={saved.logoDataUrl} alt="" />
            </div>
          )}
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

        <Button type="submit" full className="mt-4">
          Guardar
        </Button>
      </form>
    </>
  );
}
