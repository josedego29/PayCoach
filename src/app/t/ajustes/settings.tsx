"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { FilterChip } from "@/components/FilterChip";
import { IconBell, IconBook, IconCard, IconCheck, IconClock, IconDoc, IconLogout, IconMessage, IconPalette, IconStar } from "@/components/icons";
import { InstallPrompt } from "@/components/InstallPrompt";
import { ListRow } from "@/components/ListRow";
import { ProBadge } from "@/components/Pro";
import { ScreenTitle } from "@/components/ScreenTitle";
import { tryAction } from "@/components/run-action";
import { Toggle } from "@/components/Toggle";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import {
  countClients,
  getTrainer,
  getTrainerSettings,
  isPro,
  listMessageTemplates,
  listProFeatures,
  setPro,
  updateTrainerSettings,
} from "@/lib/services";

const ASK_OPTIONS = [0, 5, 10, 15, 30];

export function Settings() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const router = useRouter();
  const [askOpen, setAskOpen] = useState(false);
  const trainer = getTrainer(trainerId);
  const s = getTrainerSettings(trainerId);
  const clients = countClients(trainerId).todos;
  const templates = listMessageTemplates(trainerId).length;
  const name = trainer?.name ?? "Coach";
  const pro = isPro(trainerId);

  // "Ver Flexivo PRO" llega con #pro; la tarjeta se pinta después de cargar los datos.
  useEffect(() => {
    if (window.location.hash === "#pro") document.getElementById("pro")?.scrollIntoView();
  }, []);

  return (
    <>
      <ScreenTitle title="Ajustes" />
      <div className="mt-4 flex items-center gap-4">
        <Avatar name={name} size={64} />
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-semibold">{name}</p>
          <p className="text-sm text-muted">
            {trainer?.title ?? "Entrenador personal"} · {clients} clientes
          </p>
        </div>
      </div>

      <section id="pro" className="mt-5 scroll-mt-4 rounded-3xl border-[1.5px] border-warn bg-surface2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
            <IconStar className="h-5 w-5 fill-warn text-warn" /> Flexivo PRO
          </h2>
          <span className="rounded-xl bg-warn/20 px-2.5 py-1 text-xs font-bold text-warn">{pro ? "PRO activo" : "Probalo gratis"}</span>
        </div>
        <ul className="mt-3 flex flex-col gap-2.5">
          {listProFeatures().map((f) => (
            <li key={f.key} className="flex gap-2.5 text-[15px] leading-[22px]">
              <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-accent-ink" />
              {f.title}
            </li>
          ))}
        </ul>
        {!pro && (
          <button
            type="button"
            onClick={() => tryAction(() => setPro(trainerId, true), "PRO activado (simulado)")}
            className="mt-4 h-[52px] w-full rounded-2xl bg-warn text-base font-bold text-on-accent"
          >
            Ver Flexivo PRO
          </button>
        )}
      </section>

      <div className="mt-3">
        <ListRow first icon={<IconMessage className="h-[22px] w-[22px]" />} title="Mensajes de felicitación" value={<span className="text-sm text-muted">{templates} listos</span>} href="/t/ajustes/mensajes/" />
        <ListRow
          icon={<IconPalette className="h-[22px] w-[22px]" />}
          title="Personalización"
          subtitle="Nombre, color y bienvenida"
          badge={pro ? undefined : <ProBadge />}
          href="/t/ajustes/personalizacion/"
        />
        <ListRow
          icon={<IconClock className="h-[22px] w-[22px]" />}
          title="Preguntar asistencia"
          value={<span className="text-sm text-muted">{s.askAttendanceAfterMin === 0 ? "Al terminar" : `${s.askAttendanceAfterMin} min después`}</span>}
          onClick={() => setAskOpen((o) => !o)}
        />
        {askOpen && (
          <div className="flex flex-wrap gap-1.5 pb-3">
            {ASK_OPTIONS.map((m) => (
              <FilterChip
                key={m}
                label={m === 0 ? "Al terminar" : `${m} min`}
                selected={s.askAttendanceAfterMin === m}
                onClick={() => {
                  if (tryAction(() => updateTrainerSettings(trainerId, { askAttendanceAfterMin: m }))) setAskOpen(false);
                }}
              />
            ))}
          </div>
        )}
        <ListRow
          icon={<IconCheck className="h-[22px] w-[22px]" />}
          title="Descontar sesión si no asiste"
          subtitle="Se puede cambiar por cliente"
          value={<Toggle label="Descontar sesión si no asiste" checked={s.deductOnNoShow} onChange={(v) => tryAction(() => updateTrainerSettings(trainerId, { deductOnNoShow: v }))} />}
          chevron={false}
        />
        <ListRow
          icon={<IconBell className="h-[22px] w-[22px]" />}
          title="Aviso por WhatsApp si no paga"
          subtitle="Después de los avisos en la app"
          badge={pro ? undefined : <ProBadge />}
          value={<Toggle label="Aviso por WhatsApp si no paga" checked={pro && s.whatsappOnOverdue} disabled={!pro} onChange={(v) => tryAction(() => updateTrainerSettings(trainerId, { whatsappOnOverdue: v }))} />}
          chevron={false}
        />
        <ListRow icon={<IconCard className="h-[22px] w-[22px]" />} title="Paquetes que vendés" subtitle="Sesiones, frecuencia y precio" href="/t/ajustes/paquetes/" />
        <ListRow icon={<IconDoc className="h-[22px] w-[22px]" />} title="Reporte del mes" subtitle="Total cobrado y CSV" href="/t/reporte/" />
        <ListRow icon={<IconBook className="h-[22px] w-[22px]" />} title="Biblioteca de ejercicios" href="/t/biblioteca/" />
        <ListRow danger icon={<IconLogout className="h-[22px] w-[22px]" />} title="Cerrar sesión" chevron={false} onClick={() => router.push("/")} />
        <div className="border-t border-line" />
      </div>
      <InstallPrompt className="mt-4" />
      <p className="mt-6 text-center text-xs text-muted">Flexivo · demostración. Los datos son de ejemplo y se guardan en este navegador.</p>
    </>
  );
}
