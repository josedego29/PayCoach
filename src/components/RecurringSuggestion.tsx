"use client";

import { useState } from "react";
import { dismissRecurringSuggestion, listClientRecurringSlots, removeRecurringSlot } from "@/lib/services";
import { Button } from "./Button";
import { firstName } from "./dates";
import { tryAction } from "./run-action";
import { Sheet } from "./Sheet";

/** Sugerencia de quitar el horario fijo a quien falta seguido. El coach decide. */
export function RecurringSuggestion({
  trainerId,
  clientId,
  clientName,
  detail,
}: {
  trainerId: string;
  clientId: string;
  clientName: string;
  detail: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const name = firstName(clientName);

  function remove() {
    const ok = tryAction(
      () => {
        for (const slot of listClientRecurringSlots(trainerId, clientId)) removeRecurringSlot(trainerId, slot.id);
      },
      `Listo. ${name} ahora agenda por su cuenta.`,
    );
    if (ok) setConfirming(false);
  }

  return (
    <article className="rounded-[20px] border-[1.5px] border-warn bg-surface p-4 shadow-card">
      <p className="text-sm leading-5">{detail}</p>
      <div className="mt-3 flex gap-2.5">
        <Button size="sm" variant="danger" className="flex-[1.5] !px-2" onClick={() => setConfirming(true)}>
          Quitar horario fijo
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1 !px-2"
          onClick={() => tryAction(() => dismissRecurringSuggestion(trainerId, clientId), "Se mantiene el horario fijo")}
        >
          Mantener
        </Button>
      </div>
      {confirming && (
        <Sheet title="Quitar horario fijo" onClose={() => setConfirming(false)}>
          <p className="text-sm leading-5">
            ¿Quitarle el horario fijo a {name}? Se cancelan las sesiones futuras que se agendaron solas y los espacios vuelven a ofrecerse.
          </p>
          <div className="mt-4 flex gap-2.5">
            <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>
              Volver
            </Button>
            <Button variant="danger" className="flex-1" onClick={remove}>
              Sí, quitar
            </Button>
          </div>
        </Sheet>
      )}
    </article>
  );
}
