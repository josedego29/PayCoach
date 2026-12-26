"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Card } from "@/components/Card";
import { FilterChip } from "@/components/FilterChip";
import { IconBell, IconBook, IconCalendar, IconCard, IconCheck, IconClock, IconDoc, IconLock, IconLogout, IconMessage, IconPalette } from "@/components/icons";
import { InstallPrompt } from "@/components/InstallPrompt";
import { ListRow } from "@/components/ListRow";
import { MembershipSummary } from "@/components/membership";
import { ScreenTitle } from "@/components/ScreenTitle";
import { tryAction } from "@/components/run-action";
import { Toggle } from "@/components/Toggle";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import {
  countClients,
  getTrainer,
  getTrainerSettings,
  getMembership,
  listMessageTemplates,
  setClientReschedulesPerMonth,
  setRescheduleCutoffHours,
  listBlockedDays,
  listRecurringSlots,
  today,
  updateTrainerSettings,
} from "@/lib/services";
import { RESCHEDULE_CUTOFF_OPTIONS } from "@/lib/domain/types";

const ASK_OPTIONS = [0, 5, 10, 15, 30];

const cutoffLabel = (hours: number) => (hours === 0 ? "Sin límite" : `${hours} horas`);

export function Settings() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <Body trainerId={trainerId} />;
}

function Body({ trainerId }: { trainerId: string }) {
  const router = useRouter();
  const [askOpen, setAskOpen] = useState(false);
  const [cutoffOpen, setCutoffOpen] = useState(false);
  const trainer = getTrainer(trainerId);
  const s = getTrainerSettings(trainerId);
  const clients = countClients(trainerId).todos;
  const templates = listMessageTemplates(trainerId).length;
  const name = trainer?.name ?? "Coach";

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

      <Card className="mt-5 !rounded-3xl !p-5">
        <h2 className="mb-2 text-[13px] font-bold uppercase tracking-[0.06em] text-muted">Tu membresía</h2>
        <MembershipSummary m={getMembership(trainerId)} />
      </Card>
      <ListRow first icon={<IconCard className="h-[22px] w-[22px]" />} title="Administrar membresía" href="/t/ajustes/membresia/" />

      <div className="mt-3">
        <ListRow icon={<IconMessage className="h-[22px] w-[22px]" />} title="Mensajes de felicitación" value={<span className="text-sm text-muted">{templates} listos</span>} href="/t/ajustes/mensajes/" />
        <ListRow
          icon={<IconPalette className="h-[22px] w-[22px]" />}
          title="Personalización"
          subtitle="Logo, nombre, color y bienvenida"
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
          value={<Toggle label="Aviso por WhatsApp si no paga" checked={s.whatsappOnOverdue} onChange={(v) => tryAction(() => updateTrainerSettings(trainerId, { whatsappOnOverdue: v }))} />}
          chevron={false}
        />
        <div className="flex min-h-16 items-center gap-3.5 border-t border-line">
          <IconCalendar className="h-[22px] w-[22px] shrink-0 text-accent-ink" />
          <div className="min-w-0 flex-1 py-2">
            <label htmlFor="reschedules" className="block text-base font-semibold">
              Reagendados por cliente
            </label>
            <p className="text-[13px] leading-[18px] text-muted">Cuántas veces al mes un cliente puede mover una sesión</p>
          </div>
          <select
            id="reschedules"
            value={s.clientReschedulesPerMonth}
            onChange={(e) => tryAction(() => setClientReschedulesPerMonth(trainerId, Number(e.target.value)), "Límite actualizado")}
            className="h-11 shrink-0 rounded-xl border-[1.5px] border-line2 bg-surface px-3 text-base font-semibold text-ink"
          >
            {Array.from({ length: 11 }, (_, n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <ListRow
          icon={<IconClock className="h-[22px] w-[22px]" />}
          title="Límite para reagendar"
          subtitle="Pasado este tiempo, tus clientes no pueden mover la sesión desde la app."
          value={<span className="text-sm text-muted">{cutoffLabel(s.rescheduleCutoffHours)}</span>}
          onClick={() => setCutoffOpen((o) => !o)}
        />
        {cutoffOpen && (
          <div role="group" aria-label="Límite para reagendar" className="flex flex-wrap gap-1.5 pb-3">
            {RESCHEDULE_CUTOFF_OPTIONS.map((h) => (
              <FilterChip
                key={h}
                label={cutoffLabel(h)}
                selected={s.rescheduleCutoffHours === h}
                onClick={() => {
                  if (tryAction(() => setRescheduleCutoffHours(trainerId, h), "Límite actualizado")) setCutoffOpen(false);
                }}
              />
            ))}
          </div>
        )}
        <ListRow
          icon={<IconLock className="h-[22px] w-[22px]" />}
          title="Días bloqueados"
          subtitle="Feriados y vacaciones"
          value={<span className="text-sm text-muted">{listBlockedDays(trainerId, today()).length}</span>}
          href="/t/ajustes/bloqueos/"
        />
        <ListRow
          icon={<IconCalendar className="h-[22px] w-[22px]" />}
          title="Horarios fijos"
          subtitle="Quién entrena siempre a la misma hora"
          value={<span className="text-sm text-muted">{listRecurringSlots(trainerId).length}</span>}
          href="/t/ajustes/horarios-fijos/"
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
