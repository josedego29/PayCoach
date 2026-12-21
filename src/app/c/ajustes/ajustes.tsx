"use client";

import { useState } from "react";
import { formatCRC } from "@/lib/format";
import { getClientPackage, updateClientSettings, type ClientPackageView } from "@/lib/services";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { IconArrowLeft, IconBell, IconCard, IconPhone, IconTag, IconUsers } from "@/components/icons";
import { ListRow } from "@/components/ListRow";
import { errorMessage } from "@/components/run-action";
import { ScreenTitle } from "@/components/ScreenTitle";
import { Toggle } from "@/components/Toggle";
import { showToast } from "@/components/toast";
import { ClientGate, ExampleNote, InvalidLink } from "../_components/gate";
import { firstName, plural } from "../dates";

const ico = "h-[22px] w-[22px]";

export function Ajustes() {
  return (
    <ClientGate>
      {(token) => {
        const view = getClientPackage(token);
        return view ? <Body token={token} view={view} /> : <InvalidLink />;
      }}
    </ClientGate>
  );
}

function Body({ token, view }: { token: string; view: ClientPackageView }) {
  const { client, coachName, pkg } = view;
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(client.sinpePhone);
  const hasCard = Boolean(client.cardLast4);
  const method = client.preferredMethod === "card" && hasCard ? "card" : "sinpe";

  function run(patch: Parameters<typeof updateClientSettings>[1], ok?: string) {
    try {
      updateClientSettings(token, patch);
      if (ok) showToast(ok);
      return true;
    } catch (e) {
      showToast(errorMessage(e), "info");
      return false;
    }
  }

  function toggleMethod() {
    if (!hasCard) {
      showToast("No tenés una tarjeta guardada. Pagás por SINPE Móvil.", "info");
      return;
    }
    run({ preferredMethod: method === "card" ? "sinpe" : "card" });
  }

  return (
    <div>
      <ScreenTitle title="Ajustes" />
      <div className="mt-3 flex items-center gap-4 pb-5">
        <Avatar name={client.name} size={64} />
        <div className="min-w-0">
          <p className="truncate text-xl font-semibold leading-7">{client.name}</p>
          <p className="text-sm text-muted">
            {pkg ? `Paquete de ${plural(pkg.sessions + pkg.extraSessions, "sesión", "sesiones")} · ${formatCRC(pkg.priceCRC)}` : "Sin paquete"}
          </p>
        </div>
      </div>

      <div className="border-b border-line">
        <ListRow
          first
          icon={<IconTag className={ico} />}
          title="Mi paquete"
          value={<span className="text-sm text-muted">{pkg ? plural(pkg.sessions + pkg.extraSessions, "sesión", "sesiones") : "Sin paquete"}</span>}
          href="/c/paquete/"
        />
        <ListRow
          icon={<IconCard className={ico} />}
          title="Método de pago"
          value={<span className="text-sm text-muted">{method === "card" ? `Tarjeta •• ${client.cardLast4}` : "SINPE"}</span>}
          onClick={toggleMethod}
        />
        <ListRow
          icon={<IconPhone className={ico} />}
          title="SINPE Móvil"
          value={<span className="text-sm text-muted">{client.sinpePhone}</span>}
          onClick={() => {
            setPhone(client.sinpePhone);
            setEditing((e) => !e);
          }}
        />
        {editing && (
          <form
            className="flex items-center gap-2 pb-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (run({ sinpePhone: phone.trim() }, "Guardamos tu SINPE Móvil.")) setEditing(false);
            }}
          >
            <input
              aria-label="Tu número de SINPE Móvil"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              placeholder="8888-0000"
              className="h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-line2 bg-transparent px-3.5 text-base text-ink"
            />
            <Button type="submit" size="sm">
              Guardar
            </Button>
          </form>
        )}
        <ListRow
          icon={<IconBell className={ico} />}
          title="Recordatorios de pago"
          value={
            <Toggle
              label="Recordatorios de pago"
              checked={client.paymentReminders}
              onChange={(v) => run({ paymentReminders: v })}
            />
          }
          chevron={false}
        />
        <ListRow icon={<IconUsers className={ico} />} title="Mi coach" value={<span className="text-sm text-muted">{firstName(coachName)}</span>} chevron={false} />
        <ListRow icon={<IconArrowLeft className={ico} />} title="Cerrar sesión" danger href="/" chevron={false} />
      </div>
      <ExampleNote />
    </div>
  );
}
