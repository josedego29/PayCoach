import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { formatCRC } from "@/lib/format";
import { getMockCheckout } from "@/lib/services";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { completeCheckoutAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pasarela simulada" };

const field = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-700";

export default async function MockCheckout({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const view = getMockCheckout(sessionId);
  if (!view) notFound();

  return (
    <>
      <div className="bg-amber-400 px-4 py-2 text-center text-sm font-bold text-slate-900">
        Pasarela simulada — no se cobra nada
      </div>
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-6">
        <header>
          <p className="text-sm text-slate-600">Pago a {view.trainerName}</p>
          <p className="text-4xl font-bold">{formatCRC(view.amountCRC)}</p>
          <p className="text-sm text-slate-600">Cliente: {view.clientName}</p>
        </header>

        {view.status !== "open" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold">
              {view.status === "completed" ? "Este pago ya se completó." : "Este pago fue rechazado."}
            </p>
            <a href={view.returnUrl} className="mt-3 inline-block text-sm font-semibold text-teal-800 underline">
              Volver
            </a>
          </section>
        ) : (
          <ActionForm action={completeCheckoutAction} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <input type="hidden" name="sessionId" value={sessionId} />
            {view.method === "card" ? (
              <>
                <h1 className="text-lg font-semibold">Pagar con tarjeta</h1>
                <p className="text-xs text-slate-500">Campos de ejemplo: no se envían ni se guardan.</p>
                <label className="block text-sm font-medium">
                  Número de tarjeta
                  <input readOnly defaultValue="4242 4242 4242 4242" className={field} tabIndex={-1} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium">
                    Vence
                    <input readOnly defaultValue="12/30" className={field} tabIndex={-1} />
                  </label>
                  <label className="block text-sm font-medium">
                    CVC
                    <input readOnly defaultValue="123" className={field} tabIndex={-1} />
                  </label>
                </div>
                <SubmitButton full name="outcome" value="succeed">
                  Pagar {formatCRC(view.amountCRC)}
                </SubmitButton>
                <SubmitButton full variant="danger" name="outcome" value="fail">
                  Simular tarjeta rechazada
                </SubmitButton>
              </>
            ) : (
              <>
                <h1 className="text-lg font-semibold">Pagar con SINPE Móvil</h1>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
                  <li>Abrí la app de tu banco y elegí SINPE Móvil.</li>
                  <li>Enviá {formatCRC(view.amountCRC)} al número que mostraría la pasarela.</li>
                  <li>Cuando la transferencia llegue, el pago se confirma solo.</li>
                </ol>
                <p className="text-xs text-slate-500">Simulado: tocá el botón para imitar que la transferencia llegó.</p>
                <SubmitButton full name="outcome" value="succeed">
                  Simular transferencia recibida
                </SubmitButton>
              </>
            )}
          </ActionForm>
        )}
      </main>
    </>
  );
}
