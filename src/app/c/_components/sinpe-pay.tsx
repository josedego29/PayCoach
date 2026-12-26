"use client";

import { useRef, useState } from "react";
import { formatCRC } from "@/lib/format";
import { getCoachSinpeForClient } from "@/lib/services";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { errorMessage } from "@/components/run-action";
import { showToast } from "@/components/toast";
import { shrinkReceipt } from "./shrink-receipt";

const STEPS = ["Copiá el número", "Hacé el SINPE en tu banco", "Subí el comprobante"];

async function copy(text: string, ok: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(ok);
  } catch {
    showToast("Mantené presionado el número para copiarlo", "info");
  }
}

/** Pago por SINPE: número del coach (solo lectura), comprobante y referencia opcional. */
export function SinpePay({
  token,
  amountCRC,
  onSend,
}: {
  token: string;
  amountCRC: number;
  /** Reporta el SINPE; si falla, lanza y el formulario conserva lo escrito. */
  onSend: (reference: string | null, receiptDataUrl: string) => Promise<void>;
}) {
  const { phone, coachName } = getCoachSinpeForClient(token);
  const inputRef = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      setReceipt(await shrinkReceipt(file));
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setReading(false);
    }
  }

  async function send() {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      await onSend(reference.trim() || null, receipt);
    } catch (e) {
      showToast(errorMessage(e), "info");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <ol className="space-y-1.5">
        {STEPS.map((step, i) => (
          <li key={step} className="flex items-center gap-2.5 text-sm">
            <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface2 text-xs font-bold text-accent-ink">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>

      <Card tone="surface2" className="space-y-3 text-center">
        <div>
          <p className="text-[13px] text-muted">SINPE Móvil de {coachName}</p>
          <p className="select-all font-display text-[40px] font-bold leading-[48px] tracking-wide">{phone}</p>
          <p className="text-sm text-muted">
            Monto: <strong className="select-all text-ink">{formatCRC(amountCRC)}</strong>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Button size="sm" className="!px-2" onClick={() => copy(phone.replace(/\D/g, ""), "Número copiado")}>
            Copiar número
          </Button>
          <Button size="sm" variant="outline" className="!bg-bg !px-2" onClick={() => copy(String(amountCRC), "Monto copiado")}>
            Copiar monto
          </Button>
        </div>
      </Card>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Foto del comprobante"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {receipt ? (
        <>
          <figure className="rounded-2xl border border-line p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL local */}
            <img src={receipt} alt="Vista previa del comprobante" className="mx-auto max-h-72 w-auto max-w-full rounded-xl" />
            <figcaption className="mt-2 flex justify-center">
              <Button size="sm" variant="outline" disabled={busy || reading} onClick={() => inputRef.current?.click()}>
                {reading ? "Procesando…" : "Cambiar"}
              </Button>
            </figcaption>
          </figure>
          <label className="block">
            <span className="mb-1 block text-[13px] text-muted">Referencia del SINPE (opcional)</span>
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              autoComplete="off"
              maxLength={30}
              placeholder="Ej. 123456"
              className="h-12 w-full rounded-xl border-[1.5px] border-line2 bg-transparent px-3.5 text-base text-ink"
            />
          </label>
          <Button full disabled={busy || reading} onClick={send}>
            {busy ? "Enviando…" : "Enviar comprobante"}
          </Button>
        </>
      ) : (
        <Button full disabled={reading} onClick={() => inputRef.current?.click()}>
          {reading ? "Procesando…" : "Subir comprobante"}
        </Button>
      )}
    </div>
  );
}
