"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { IconClose } from "@/components/icons";
import { tryAction } from "@/components/run-action";
import type { Payment } from "@/lib/domain/types";
import { formatCRC } from "@/lib/format";
import { confirmSinpe, rejectSinpe } from "@/lib/services";

/** Fila de "SINPE por confirmar": miniatura del comprobante, Confirmar y No llegó. */
export function SinpePending({ trainerId, payment, clientName }: { trainerId: string; payment: Payment; clientName: string }) {
  const [viewing, setViewing] = useState(false);
  const receipt = payment.receiptDataUrl;
  const confirm = () => tryAction(() => confirmSinpe(trainerId, payment.id), `SINPE de ${clientName} confirmado`);
  const reject = () => tryAction(() => rejectSinpe(trainerId, payment.id), "Marcaste que el SINPE no llegó");

  return (
    <Card className="!p-3.5">
      <div className="flex items-center gap-3">
        {receipt ? (
          <button
            type="button"
            aria-label={`Ver comprobante de ${clientName}`}
            aria-haspopup="dialog"
            onClick={() => setViewing(true)}
            className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-line2 bg-bg"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL guardado en el navegador */}
            <img src={receipt} alt="" className="h-full w-full object-contain" />
          </button>
        ) : (
          <Avatar name={clientName} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold">{clientName}</p>
          <p className="text-[13px] text-muted">{formatCRC(payment.amountCRC)} · SINPE Móvil</p>
          {!receipt && <p className="break-words text-[13px] text-muted">Sin comprobante{payment.reference && ` · Ref. ${payment.reference}`}</p>}
        </div>
        <Button size="sm" onClick={confirm}>
          Confirmar
        </Button>
      </div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{receipt ? "Tocá la imagen para revisarla" : ""}</span>
        <button type="button" onClick={reject} className="h-11 px-2 text-[13px] font-semibold text-muted underline-offset-2 hover:underline">
          No llegó
        </button>
      </div>
      {viewing && receipt && (
        <Viewer
          src={receipt}
          clientName={clientName}
          payment={payment}
          onClose={() => setViewing(false)}
          onConfirm={() => {
            if (confirm()) setViewing(false);
          }}
          onReject={() => {
            if (reject()) setViewing(false);
          }}
        />
      )}
    </Card>
  );
}

/** Comprobante a pantalla completa. <dialog> modal: atrapa el foco y se cierra con Escape. */
function Viewer({
  src,
  clientName,
  payment,
  onClose,
  onConfirm,
  onReject,
}: {
  src: string;
  clientName: string;
  payment: Payment;
  onClose: () => void;
  onConfirm: () => void;
  onReject: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={`Comprobante de ${clientName}`}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink"
    >
      <div className="mx-auto flex h-full w-full max-w-md flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-semibold">{clientName}</p>
            <p className="font-display text-2xl font-bold">{formatCRC(payment.amountCRC)}</p>
            {payment.reference && <p className="break-words text-[13px] text-muted">Ref. {payment.reference}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface"
          >
            <IconClose className="h-5 w-5" />
          </button>
        </div>
        <div className="my-3 min-h-0 flex-1 rounded-2xl bg-surface p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL guardado en el navegador */}
          <img src={src} alt={`Comprobante de SINPE de ${clientName}`} className="h-full w-full object-contain" />
        </div>
        <div className="flex gap-2.5">
          <Button variant="outline" className="flex-1" onClick={onReject}>
            No llegó
          </Button>
          <Button className="flex-1" onClick={onConfirm}>
            Confirmar
          </Button>
        </div>
      </div>
    </dialog>
  );
}
