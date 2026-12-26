"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { BackHeader } from "@/components/BackHeader";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { CopyButton } from "@/components/CopyButton";
import { IconCheck, IconEdit, IconPlus, IconRuler, IconStar, IconTrash } from "@/components/icons";
import { ListRow } from "@/components/ListRow";
import { tryAction } from "@/components/run-action";
import { EmptyNote, MissingState, SampleNote, SectionHeader } from "@/components/Section";
import { Segments } from "@/components/Segments";
import { TechniqueChips } from "@/components/technique";
import { Toggle } from "@/components/Toggle";
import { Skeleton, useTrainerId } from "@/components/useDemo";
import { weekdaysLabel } from "@/components/dates";
import type { ClientSummary, Payment } from "@/lib/domain/types";
import { clientLinkHref, clientLinkUrl, formatCRC, formatDateTimeCR } from "@/lib/format";
import {
  deleteRoutine,
  getClientSummary,
  getTrainerSettings,
  listClientRoutines,
  listPayments,
  setClientDeductOnNoShow,
} from "@/lib/services";

export function ClientDetail() {
  const id = useSearchParams().get("id");
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  const summary = id ? getClientSummary(trainerId, id) : null;
  if (!summary) {
    return (
      <>
        <BackHeader href="/t/clientes/" label="Clientes" />
        <MissingState title="No encontramos a ese cliente" text="Puede que se haya borrado al restablecer los datos." href="/t/clientes/" label="Volver a Clientes" />
      </>
    );
  }
  return <Detail trainerId={trainerId} summary={summary} />;
}

function payLine(summary: ClientSummary, last: Payment | undefined): string {
  if (summary.pkg?.state === "pendiente_sinpe") return "Esperando que confirmes el SINPE";
  if (!last) return summary.statusDetail;
  const when = formatDateTimeCR(last.confirmedAt ?? last.createdAt).slice(0, 5);
  const how = last.method === "card" ? `Tarjeta •• ${summary.client.cardLast4 ?? ""}`.trim() : "SINPE Móvil";
  return `Paquete pagado el ${when} · ${how}`;
}

function Detail({ trainerId, summary }: { trainerId: string; summary: ClientSummary }) {
  const { client, pkg, progress, status } = summary;
  const settings = getTrainerSettings(trainerId);
  const routines = listClientRoutines(trainerId, client.id);
  const payments = listPayments(trainerId, client.id);
  const lastPaid = payments
    .filter((p) => p.status === "paid" && p.kind === "paquete")
    .sort((a, b) => (b.confirmedAt ?? b.createdAt).localeCompare(a.confirmedAt ?? a.createdAt))[0];
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const sinpe = pkg?.state === "pendiente_sinpe";
  const tone =
    status === "al_dia" ? { box: "border-accent", text: "text-accent-ink", word: "Al día" }
    : sinpe || status === "pendiente" ? { box: "border-warn", text: "text-warn", word: sinpe ? "SINPE por confirmar" : "Pendiente" }
    : { box: "border-neg", text: "text-neg", word: "Vencido" };
  const deduct = client.deductOnNoShow ?? settings.deductOnNoShow;
  const total = progress?.total ?? 0;

  return (
    <>
      <BackHeader href="/t/clientes/" label="Clientes" />
      <div className="mt-3 flex items-center gap-4">
        <Avatar name={client.name} size={72} />
        <div className="min-w-0">
          <h1 className="truncate font-display text-[26px] font-semibold leading-8">{client.name}</h1>
          <p className="text-sm leading-5 text-muted">
            {pkg ? `Paquete de ${pkg.sessions + pkg.extraSessions} sesiones · ${formatCRC(pkg.priceCRC)}` : "Sin paquete"}
          </p>
        </div>
      </div>

      <section className={`mt-4 rounded-3xl border-[1.5px] bg-surface p-5 ${tone.box}`}>
        <p className="text-[13px] font-semibold text-muted">Estado de pago</p>
        <p className={`mt-2 flex items-center gap-2.5 font-display text-[34px] font-bold leading-[38px] ${tone.text}`}>
          {status === "al_dia" && <IconCheck className="h-[30px] w-[30px] [stroke-width:2.6]" />}
          {tone.word}
        </p>
        <p className="mt-2 text-sm leading-5">{payLine(summary, lastPaid)}</p>
        {status !== "al_dia" && !sinpe && <p className="mt-1 text-sm text-muted">{summary.statusDetail} · {formatCRC(summary.amountDueCRC)}</p>}
      </section>

      <Card className="mt-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-muted">Progreso del paquete</span>
          {progress && (
            <span className="inline-flex items-center gap-1 text-[13px] font-bold text-warn">
              <IconStar className="h-4 w-4 fill-current" /> Racha de {progress.streak}
            </span>
          )}
        </div>
        <p className="mt-2 font-display text-xl font-semibold leading-6">
          {progress ? `${progress.attended} de ${total} sesiones` : "Todavía sin sesiones"}
        </p>
        {progress && <Segments total={total} filled={progress.attended} className="mt-2.5" />}
      </Card>

      <div className="mt-3">
        <ListRow
          first
          icon={<IconRuler className="h-[22px] w-[22px]" />}
          title="Progreso"
          subtitle="Pesos, series y repeticiones que registra"
          href={`/t/progreso/?cliente=${client.id}`}
        />
      </div>

      <Card tone="surface2" className="mt-3 !py-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-base font-semibold">Descontar sesión si no asiste</p>
            <p className="text-[13px] text-muted">{client.deductOnNoShow === null ? "Usa el ajuste general" : "Ajuste propio de este cliente"}</p>
          </div>
          <Toggle label="Descontar sesión si no asiste" checked={deduct} onChange={(v) => tryAction(() => setClientDeductOnNoShow(trainerId, client.id, v))} />
        </div>
      </Card>

      <Card tone="surface2" className="mt-3">
        <p className="text-[13px] font-semibold text-muted">Enlace del cliente</p>
        <p className="mt-1 break-all text-[13px] leading-[18px]">{clientLinkUrl(client.accessToken)}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <CopyButton text={clientLinkUrl(client.accessToken)} />
          <Button href={clientLinkHref(client.accessToken)} variant="outline" size="sm">
            Abrir como cliente
          </Button>
        </div>
      </Card>

      <SectionHeader
        title="Rutinas"
        className="mt-6"
        right={
          <Button href={`/t/favoritas/?cliente=${client.id}`} size="sm">
            <IconPlus className="h-4 w-4" /> Asignar
          </Button>
        }
      />
      {routines.length === 0 && <EmptyNote>Todavía no tiene rutinas. Tocá Asignar para elegir una.</EmptyNote>}
      <div className="flex flex-col gap-3">
        {routines.map((r) => (
          <Card key={r.id}>
            <p className="text-base font-semibold">{r.name}</p>
            <p className="text-[13px] text-muted">
              {weekdaysLabel(r.weekdays)} · {r.exercises.length} ejercicios
            </p>
            <TechniqueChips exercises={r.exercises} className="mt-2" />
            {confirmId === r.id ? (
              <div className="mt-3">
                <p className="text-sm">¿Eliminar &quot;{r.name}&quot;? No se puede deshacer.</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => setConfirmId(null)}>
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    className="flex-1"
                    onClick={() => {
                      if (tryAction(() => deleteRoutine(trainerId, r.id), "Rutina eliminada")) setConfirmId(null);
                    }}
                  >
                    Sí, eliminar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <Link
                  prefetch={false}
                  href={`/t/rutina/?cliente=${client.id}&id=${r.id}`}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] border-line2 text-sm font-semibold"
                >
                  <IconEdit className="h-4 w-4" /> Editar
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmId(r.id)}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] border-neg/50 text-sm font-semibold text-neg"
                >
                  <IconTrash className="h-4 w-4" /> Eliminar
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>
      <SampleNote />
    </>
  );
}
