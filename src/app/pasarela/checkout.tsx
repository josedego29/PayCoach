"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatCRC } from "@/lib/format";
import { completeMockCheckout, getMockCheckout } from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { errorMessage } from "@/components/run-action";
import { Skeleton, useDemo } from "@/components/useDemo";

const field = "mt-1 block min-h-11 w-full rounded-lg border border-edge bg-surface2 px-3 py-2 text-muted";

function withPago(returnUrl: string, ok: boolean): string {
  return `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}pago=${ok ? "ok" : "rechazado"}`;
}

export function MockCheckout() {
  const router = useRouter();
  const sessionId = useSearchParams().get("session") ?? "";
  const { mounted } = useDemo();
  if (!mounted) return <Skeleton />;
  const view = getMockCheckout(sessionId);
  if (!view) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 space-y-3 px-4 py-10">
        <h1 className="text-2xl font-bold">Esta sesión de pago no existe</h1>
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Ir al inicio
        </Link>
      </main>
    );
  }

  const pay = (outcome: "succeed" | "fail") => async () => {
    try {
      const done = await completeMockCheckout(sessionId, outcome);
      router.push(withPago(done.returnUrl, done.status === "completed"));
      return {};
    } catch (e) {
      return { error: errorMessage(e) };
    }
  };

  return (
    <>
      <div className="bg-warn px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-center text-sm font-bold text-bg">
        Pasarela simulada — no se cobra nada
      </div>
      <main className="mx-auto w-full max-w-md flex-1 space-y-4 px-4 py-6">
        <header>
          <p className="text-sm text-muted">Pago a {view.trainerName}</p>
          <p className="text-4xl font-bold">{formatCRC(view.amountCRC)}</p>
          <p className="text-sm text-muted">Cliente: {view.clientName}</p>
        </header>

        {view.status !== "open" ? (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <p className="font-semibold">
              {view.status === "completed" ? "Este pago ya se completó." : "Este pago fue rechazado."}
            </p>
            <Link
              href={withPago(view.returnUrl, view.status === "completed")}
              className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-accent underline"
            >
              Volver
            </Link>
          </section>
        ) : (
          <div className="space-y-4 rounded-2xl border border-line bg-surface p-4">
            {view.method === "card" ? (
              <>
                <h1 className="text-lg font-semibold">Pagar con tarjeta</h1>
                <p className="text-xs text-muted">Campos de ejemplo: no se envían ni se guardan.</p>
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
                <ActionButton full label={`Pagar ${formatCRC(view.amountCRC)}`} run={pay("succeed")} />
                <ActionButton full variant="danger" label="Simular tarjeta rechazada" run={pay("fail")} />
              </>
            ) : (
              <>
                <h1 className="text-lg font-semibold">Pagar con SINPE Móvil</h1>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
                  <li>Abrí la app de tu banco y elegí SINPE Móvil.</li>
                  <li>Enviá {formatCRC(view.amountCRC)} al número que mostraría la pasarela.</li>
                  <li>Cuando la transferencia llegue, el pago se confirma solo.</li>
                </ol>
                <p className="text-xs text-muted">Simulado: tocá el botón para imitar que la transferencia llegó.</p>
                <ActionButton full label="Simular transferencia recibida" run={pay("succeed")} />
              </>
            )}
          </div>
        )}
      </main>
    </>
  );
}
