import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { formatCRC, formatDate, formatDateTimeCR, METHOD_LABEL } from "@/lib/format";
import { getClient, listPayments } from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { CopyButton } from "@/components/CopyButton";
import { PaymentStatusBadge, StatusBadge } from "@/components/StatusBadge";
import { requireTrainer } from "../../../_lib/session";
import { recordSessionAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cliente" };

export default async function ClientDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const trainer = await requireTrainer();
  const data = getClient(trainer.id, id);
  if (!data) notFound();
  const { client, plan, status } = data;
  const payments = listPayments(trainer.id, client.id);
  const link = `/c/${client.accessToken}`;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{client.name}</h1>
        <p className="text-sm text-slate-600">
          {client.whatsapp} · {plan.name} ({formatCRC(plan.priceCRC)})
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <StatusBadge status={status} large />
          <span className="text-sm text-slate-700">
            {plan.kind === "monthly"
              ? client.paidThrough
                ? `Cubierto hasta ${formatDate(client.paidThrough)}`
                : "Nunca ha pagado"
              : `${client.sessionsRemaining ?? 0} sesiones restantes`}
          </span>
        </div>
      </header>

      {plan.kind === "sessions" && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Sesiones</h2>
          <p className="mb-3 text-sm text-slate-600">Descontá una sesión cuando el cliente entrene.</p>
          <ActionButton action={recordSessionAction} field="clientId" value={client.id} label="Descontar sesión" />
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Enlace del cliente</h2>
        <p className="mb-3 break-all text-sm text-slate-600">{link}</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton path={link} />
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Abrir como cliente
          </a>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Historial de pagos</h2>
        {payments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Todavía no hay pagos.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {payments.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{formatCRC(p.amountCRC)}</span>
                  <PaymentStatusBadge status={p.status} />
                </div>
                <p className="text-sm text-slate-700">
                  {METHOD_LABEL[p.method]} · {formatDateTimeCR(p.createdAt)}
                </p>
                <p className="break-all text-xs text-slate-500">Referencia: {p.reference}</p>
                {p.fees && (
                  <p className="mt-1 text-xs text-slate-600">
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
