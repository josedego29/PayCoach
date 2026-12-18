import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { formatCRC, formatDate, METHOD_LABEL } from "@/lib/format";
import { getClientPortal } from "@/lib/services";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { PaymentStatusBadge, StatusBadge } from "@/components/StatusBadge";
import { startCheckoutAction, submitSinpeAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tu plan" };

export default async function ClientPortal({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ pago?: string }>;
}) {
  const { token } = await params;
  const { pago } = await searchParams;
  const view = getClientPortal(token);
  if (!view) notFound();
  const { trainer, client, plan, status, amountDueCRC, availableMethods, payments } = view;
  const has = (m: string) => availableMethods.includes(m as never);
  const awaiting = payments.some((p) => p.status === "pending_confirmation");
  const covered =
    plan.kind === "monthly"
      ? client.paidThrough
        ? `Cubierto hasta ${formatDate(client.paidThrough)}`
        : "Todavía no has pagado"
      : `${client.sessionsRemaining ?? 0} sesiones restantes`;

  return (
    <main className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 py-6">
      <header>
        <p className="text-sm text-slate-600">Entrenador: {trainer.name}</p>
        <h1 className="text-2xl font-bold">Hola, {client.name.split(" ")[0]}</h1>
        <p className="text-sm text-slate-700">{plan.name}</p>
      </header>

      {pago === "ok" && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-900">
          ¡Pago recibido! Gracias.
        </p>
      )}
      {pago === "rechazado" && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-900">
          El pago fue rechazado. Probá de nuevo o usá otro método.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
        <StatusBadge status={status} large />
        <p className="mt-3 text-sm text-slate-700">{covered}</p>
        <p className="mt-4 text-sm text-slate-600">Monto a pagar</p>
        <p className="text-4xl font-bold">{formatCRC(amountDueCRC)}</p>
        {status === "al_dia" && <p className="mt-2 text-xs text-slate-500">Estás al día; podés adelantar tu pago si querés.</p>}
      </section>

      {awaiting && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
          Tu entrenador va a confirmar el pago que reportaste.
        </p>
      )}

      <section className="space-y-3" aria-label="Formas de pago">
        <h2 className="text-lg font-semibold">Pagá</h2>
        {has("card") && (
          <ActionForm action={startCheckoutAction}>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="method" value="card" />
            <SubmitButton full className="!min-h-12 !text-base">
              Pagar con tarjeta
            </SubmitButton>
          </ActionForm>
        )}
        {has("sinpe_gateway") && (
          <ActionForm action={startCheckoutAction}>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="method" value="sinpe" />
            <SubmitButton full className="!min-h-12 !text-base">
              Pagar con SINPE Móvil
            </SubmitButton>
          </ActionForm>
        )}
        {has("sinpe_manual") && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-semibold">SINPE Móvil a tu entrenador</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>
                Hacé un SINPE Móvil al <strong>{trainer.sinpePhone}</strong> ({trainer.name}) por{" "}
                <strong>{formatCRC(amountDueCRC)}</strong>.
              </li>
              <li>Copiá el número de referencia del comprobante.</li>
              <li>Escribilo aquí abajo y enviá.</li>
            </ol>
            <ActionForm action={submitSinpeAction} className="mt-3 space-y-2">
              {(s) => (
                <>
                  <input type="hidden" name="token" value={token} />
                  <label className="block text-sm font-medium">
                    Número de referencia
                    <input
                      name="reference"
                      required
                      minLength={6}
                      maxLength={30}
                      defaultValue={s.values?.reference}
                      autoComplete="off"
                      className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <SubmitButton full variant="secondary">
                    Ya pagué, enviar referencia
                  </SubmitButton>
                </>
              )}
            </ActionForm>
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">Tus pagos</h2>
        {payments.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">Todavía no hay pagos registrados.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {payments.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <span className="block font-medium">{formatCRC(p.amountCRC)}</span>
                  <span className="block text-xs text-slate-600">
                    {formatDate(p.createdAt.slice(0, 10))} · {METHOD_LABEL[p.method]}
                  </span>
                </span>
                <PaymentStatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
