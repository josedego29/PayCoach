"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatCRC, formatDate, formatDateTimeCR, METHOD_LABEL } from "@/lib/format";
import { getClientPortal, startGatewayCheckout } from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { errorMessage } from "@/components/run-action";
import { PaymentStatusBadge, StatusBadge } from "@/components/StatusBadge";
import { Skeleton, useDemo } from "@/components/useDemo";
import { SinpeForm } from "./sinpe-form";

export function ClientPortal() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const pago = params.get("pago");
  const { mounted } = useDemo();
  if (!mounted) return <Skeleton />;
  const view = getClientPortal(token);
  if (!view) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 space-y-3 px-4 py-10">
        <h1 className="text-2xl font-bold">Este enlace no es válido</h1>
        <p className="text-slate-700">
          En el demo, los datos viven solo en el teléfono donde se creó el enlace. Abrí PayCoach desde este mismo teléfono.
        </p>
        <Link href="/" className="inline-block font-semibold text-teal-800 underline">
          Ir al inicio
        </Link>
      </main>
    );
  }
  const {
    trainer,
    client,
    plan,
    status,
    amountDueCRC,
    availableMethods,
    pendingPayment,
    payments,
  } = view;
  const has = (m: string) => availableMethods.includes(m as never);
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
        <h1 className="text-2xl font-bold">
          Hola, {client.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-slate-700">{plan.name}</p>
      </header>

      {pago === "ok" && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-900"
        >
          ¡Pago recibido! Gracias.
        </p>
      )}
      {pago === "rechazado" && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-900"
        >
          El pago fue rechazado. Probá de nuevo o usá otro método.
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
        <StatusBadge status={status} large />
        <p className="mt-3 text-sm text-slate-700">{covered}</p>
        <p className="mt-4 text-sm text-slate-600">Monto a pagar</p>
        <p className="text-4xl font-bold">{formatCRC(amountDueCRC)}</p>
        {status === "al_dia" && (
          <p className="mt-2 text-xs text-slate-500">
            Estás al día; podés adelantar tu pago si querés.
          </p>
        )}
      </section>

      {pendingPayment ? (
        <section
          role="status"
          aria-label="Pago por confirmar"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          Ya reportaste un SINPE de {formatCRC(pendingPayment.amountCRC)} el{" "}
          {formatDateTimeCR(pendingPayment.createdAt)}. Tu entrenador lo está
          revisando.
        </section>
      ) : (
        <section className="space-y-3" aria-label="Formas de pago">
          <h2 className="text-lg font-semibold">Pagá</h2>
          {has("card") && (
            <ActionButton
              full
              className="!min-h-12 !text-base"
              label="Pagar con tarjeta"
              run={async () => {
                try {
                  const { checkoutUrl } = await startGatewayCheckout(token, "card");
                  router.push(checkoutUrl);
                  return {};
                } catch (e) {
                  return { error: errorMessage(e) };
                }
              }}
            />
          )}
          {has("sinpe_gateway") && (
            <ActionButton
              full
              className="!min-h-12 !text-base"
              label="Pagar con SINPE Móvil"
              run={async () => {
                try {
                  const { checkoutUrl } = await startGatewayCheckout(token, "sinpe");
                  router.push(checkoutUrl);
                  return {};
                } catch (e) {
                  return { error: errorMessage(e) };
                }
              }}
            />
          )}
          {has("sinpe_manual") && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="font-semibold">SINPE Móvil a tu entrenador</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                <li>
                  Hacé un SINPE Móvil al <strong>{trainer.sinpePhone}</strong> (
                  {trainer.name}) por <strong>{formatCRC(amountDueCRC)}</strong>
                  .
                </li>
                <li>Copiá el número de referencia del comprobante.</li>
                <li>Escribilo aquí abajo y enviá.</li>
              </ol>
              <SinpeForm token={token} />
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">Tus pagos</h2>
        {payments.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">
            Todavía no hay pagos registrados.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {payments.slice(0, 5).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <span>
                  <span className="block font-medium">
                    {formatCRC(p.amountCRC)}
                  </span>
                  <span className="block text-xs text-slate-600">
                    {formatDateTimeCR(p.createdAt)} · {METHOD_LABEL[p.method]}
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
