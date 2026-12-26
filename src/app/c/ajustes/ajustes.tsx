"use client";

import { formatCRC } from "@/lib/format";
import { getClientPackage, updateClientSettings, type ClientPackageView } from "@/lib/services";
import { Avatar } from "@/components/Avatar";
import { IconLogout, IconBell, IconCard, IconTag, IconUsers } from "@/components/icons";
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
  const hasCard = Boolean(client.cardLast4);
  const method = client.preferredMethod === "card" && hasCard ? "card" : "sinpe";

  function run(patch: Parameters<typeof updateClientSettings>[1]) {
    try {
      updateClientSettings(token, patch);
    } catch (e) {
      showToast(errorMessage(e), "info");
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
        <ListRow icon={<IconUsers className={ico} />} title="Mi coach" value={<span className="text-sm text-muted">{firstName(coachName)}</span>} />
        <ListRow icon={<IconLogout className={ico} />} title="Cerrar sesión" danger href="/" chevron={false} />
      </div>
      <ExampleNote />
    </div>
  );
}
