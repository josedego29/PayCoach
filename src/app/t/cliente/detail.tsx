"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { attempt } from "@/components/run-action";
import { CopyButton } from "@/components/CopyButton";
import { PaymentStatusBadge, StatusBadge } from "@/components/StatusBadge";
import { useRequiredTrainer } from "@/components/useDemo";
import { clientLinkHref, clientLinkUrl, formatCRC, formatDate, formatDateTimeCR, METHOD_LABEL } from "@/lib/format";
import { RoutinesSection } from "./routines-section";
import { getClient, listPayments, recordSession } from "@/lib/services";

export function ClientDetail() {
  const id = useSearchParams().get("id") ?? "";
  const { trainer } = useRequiredTrainer();
  if (!trainer) return null;
  const data = getClient(trainer.id, id);
  if (!data) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Cliente no encontrado</h1>
        <Link prefetch={false} href="/t/" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Volver al panel
        </Link>
      </div>
    );
  }
  const { client, plan, status } = data;
  const payments = listPayments(trainer.id, client.id);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{client.name}</h1>
        <p className="text-sm text-muted">
          {client.whatsapp} · {plan.name} ({formatCRC(plan.priceCRC)})
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <StatusBadge status={status} large />
          <span className="text-sm text-muted">
            {plan.kind === "monthly"
              ? client.paidThrough
                ? `Cubierto hasta ${formatDate(client.paidThrough)}`
                : "Nunca ha pagado"
              : `${client.sessionsRemaining ?? 0} sesiones restantes`}
          </span>
        </div>
      </header>

      {plan.kind === "sessions" && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Sesiones</h2>
          <p className="mb-3 text-sm text-muted">Descontá una sesión cuando el cliente entrene.</p>
          <ActionButton
            run={() => attempt(() => recordSession(trainer.id, client.id), "Sesión descontada")}
            label="Descontar sesión"
          />
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Enlace del cliente</h2>
        <p className="mb-1 break-all text-sm text-muted">{clientLinkUrl(client.accessToken)}</p>
        <p className="mb-3 text-xs text-muted">En el demo, este enlace abre en este mismo teléfono.</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={clientLinkUrl(client.accessToken)} />
          <Link
            href={clientLinkHref(client.accessToken)}
            className="inline-flex min-h-11 items-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:bg-accent/90"
          >
            Ver como cliente
          </Link>
        </div>
      </section>

      <RoutinesSection trainerId={trainer.id} clientId={client.id} />

      <section>
        <h2 className="text-lg font-semibold">Historial de pagos</h2>
        {payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Todavía no hay pagos.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {payments.map((p) => (
              <li key={p.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{formatCRC(p.amountCRC)}</span>
                  <PaymentStatusBadge status={p.status} />
                </div>
                <p className="text-sm text-muted">
                  {METHOD_LABEL[p.method]} · {formatDateTimeCR(p.createdAt)}
                </p>
                <p className="break-all text-xs text-muted">Referencia: {p.reference}</p>
                {p.fees && (
                  <p className="mt-1 text-xs text-muted">
                    Comisiones (simuladas): pasarela {formatCRC(p.fees.gatewayFeeCRC)} · plataforma{" "}
                    {formatCRC(p.fees.platformFeeCRC)} · te llega {formatCRC(p.fees.netToTrainerCRC)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
