"use client";

import { useState } from "react";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { inputClass } from "@/components/Field";
import { FilterChip } from "@/components/FilterChip";
import { ProLock } from "@/components/Pro";
import { tryAction } from "@/components/run-action";
import { EmptyNote } from "@/components/Section";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import type { MessageKind } from "@/lib/domain/types";
import { addMessageTemplate, isPro, listMessageTemplates } from "@/lib/services";

const KINDS: { kind: MessageKind; label: string }[] = [
  { kind: "felicitacion", label: "Felicitaciones" },
  { kind: "recordatorio", label: "Recordatorios" },
];

export function Messages() {
  const { mounted, trainerId } = useTrainerId();
  const [kind, setKind] = useState<MessageKind>("felicitacion");
  const [text, setText] = useState("");
  if (!mounted || !trainerId) return <Skeleton />;
  const list = listMessageTemplates(trainerId, kind);
  const pro = isPro(trainerId);

  return (
    <>
      <BackHeader href="/t/ajustes/" label="Ajustes" />
      <h1 className="mt-1 font-display text-[30px] font-semibold leading-9">Mensajes</h1>
      <p className="mt-1 text-sm text-muted">Flexivo te sugiere uno según lo que pasó con cada cliente y vos tocás Enviar. {"{nombre}"} se cambia por el primer nombre.</p>
      <div className="mt-4 flex gap-1.5">
        {KINDS.map((k) => (
          <FilterChip key={k.kind} label={k.label} selected={kind === k.kind} onClick={() => setKind(k.kind)} />
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2.5">
        {list.length === 0 && <EmptyNote>Todavía no hay mensajes de este tipo.</EmptyNote>}
        {list.map((m) => (
          <Card key={m.id} className="!p-3.5">
            <p className="text-sm leading-5">{m.text}</p>
            <p className="mt-1.5 text-xs text-muted">{m.trainerId ? "Propio" : "De Flexivo"}</p>
          </Card>
        ))}
      </div>
      {pro ? (
        <Card tone="surface2" className="mt-4">
          <p className="text-base font-semibold">Agregar un mensaje propio</p>
          <p className="text-[13px] text-muted">Incluido en Flexivo PRO.</p>
          <textarea
            aria-label="Texto del mensaje"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escribí tu mensaje (5 a 200 caracteres)"
            className={`${inputClass} mt-3 h-auto bg-bg py-3 text-[15px]`}
          />
          <Button
            size="sm"
            className="mt-3"
            onClick={() => {
              if (tryAction(() => addMessageTemplate(trainerId, kind, text), "Mensaje agregado")) setText("");
            }}
          >
            Agregar mensaje
          </Button>
        </Card>
      ) : (
        <ProLock feature="mensajes_propios" className="mt-4">
          Con PRO podés agregar tus propios mensajes.
        </ProLock>
      )}
    </>
  );
}
