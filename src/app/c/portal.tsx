"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatCRC, formatDateTimeCR, METHOD_LABEL } from "@/lib/format";
import { formatDate } from "@/lib/format";
import { getActiveClientToken, getClientPortal, startGatewayCheckout, today } from "@/lib/services";
import type { ClientPortalView } from "@/lib/services";
import { ActionButton } from "@/components/ActionButton";
import { DemoBar } from "@/components/DemoBar";
import { errorMessage } from "@/components/run-action";
import { PaymentStatusBadge } from "@/components/StatusBadge";
import { Skeleton, useDemo } from "@/components/useDemo";
import { IconDumbbell, IconHome, IconPin, IconScale, IconSliders } from "@/components/icons";
import { diffDays, longDate, plural, weekdayName } from "./dates";
import { SinpeForm } from "./sinpe-form";
import { Measures, Routines, Settings } from "./portal-tabs";

const TABS = [
  { id: "inicio", label: "Inicio", Icon: IconHome },
  { id: "rutinas", label: "Rutinas", Icon: IconDumbbell },
  { id: "medidas", label: "Medidas", Icon: IconScale },
  { id: "ajustes", label: "Ajustes", Icon: IconSliders },
] as const;
type TabId = (typeof TABS)[number]["id"];

const card = "rounded-3xl border border-line bg-surface";

function statusText(view: ClientPortalView, t: string): { text: string; tone: "pos" | "warn" | "neg" } {
  const { client, plan, status, pendingPayment } = view;
  if (pendingPayment) return { text: "Pago en revisión", tone: "warn" };
  if (plan.kind === "sessions") {
    if (status === "al_dia") return { text: "Al día", tone: "pos" };
    if (status === "por_vencer") return { text: "Por vencer", tone: "warn" };
    return { text: "Sin sesiones disponibles", tone: "neg" };
  }
  const left = client.paidThrough ? diffDays(t, client.paidThrough) : null;
  if (status === "al_dia") return { text: "Al día", tone: "pos" };
  if (status === "por_vencer") {
    return { text: left === 0 ? "Vence hoy" : `Vence en ${plural(left ?? 0, "día", "días")}`, tone: "warn" };
  }
  return { text: left !== null && left < 0 ? `Vencido hace ${plural(-left, "día", "días")}` : "Vencido", tone: "neg" };
}

const TONE = {
  pos: "bg-pos/15 text-pos ring-pos/30",
  warn: "bg-warn/15 text-warn ring-warn/30",
  neg: "bg-neg/15 text-neg ring-neg/30",
} as const;

export function ClientPortal() {
  const router = useRouter();
  const params = useSearchParams();
  const { mounted } = useDemo();
  if (!mounted) return <Skeleton />;
  const token = params.get("token") || getActiveClientToken() || "";
  const pago = params.get("pago");
  const tabParam = params.get("tab");
  const tab: TabId = TABS.some((x) => x.id === tabParam) ? (tabParam as TabId) : "inicio";
  const view = getClientPortal(token);
  if (!view) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 space-y-3 px-4 py-10">
        <h1 className="text-2xl font-bold">Este enlace no es válido</h1>
        <p className="text-muted">
          En el demo, los datos viven solo en el teléfono donde se creó el enlace. Abrí PayCoach desde este mismo teléfono.
        </p>
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent underline">
          Ir al inicio
        </Link>
      </main>
    );
  }
  const { trainer, client } = view;
  const tabHref = (id: TabId) => `/c/?token=${encodeURIComponent(token)}&tab=${id}`;

  return (
    <>
      <main className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))]">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm text-muted">Entrenador: {trainer.name}</p>
            <h1 className="truncate text-2xl font-bold">Hola, {client.name.split(" ")[0]}</h1>
          </div>
          <DemoBar />
        </header>

        {tab === "inicio" && <Home view={view} token={token} pago={pago} router={router} />}
        {tab === "rutinas" && <Routines token={token} />}
        {tab === "medidas" && <Measures token={token} />}
        {tab === "ajustes" && <Settings view={view} token={token} />}
      </main>

      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map(({ id, label, Icon }) => (
            <li key={id}>
              <Link
                prefetch={false}
                replace
                href={tabHref(id)}
                aria-current={tab === id ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  tab === id ? "text-accent" : "text-muted"
                }`}
              >
                <Icon className="h-6 w-6" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

function Home({
  view,
  token,
  pago,
  router,
}: {
  view: ClientPortalView;
  token: string;
  pago: string | null;
  router: ReturnType<typeof useRouter>;
}) {
  const { trainer, client, plan, status, amountDueCRC, availableMethods, pendingPayment, payments, nextPaymentDate, nextSession } = view;
  const t = today();
  const has = (m: string) => availableMethods.includes(m as never);
  const st = statusText(view, t);
  const owes = !pendingPayment && status !== "al_dia";
  const left = client.sessionsRemaining ?? 0;

  const onlyManual = has("sinpe_manual") && !has("card") && !has("sinpe_gateway");
  const options = (
    <>
      {has("card") && (
        <ActionButton
          full
          className="!min-h-12 !rounded-2xl !text-base"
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
          className="!min-h-12 !rounded-2xl !text-base"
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
        <details open={onlyManual && owes} className="rounded-2xl border border-line bg-surface2">
          <summary className="flex min-h-12 cursor-pointer list-none items-center px-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            Ya pagué por SINPE al número de mi entrenador
          </summary>
          <div className="px-4 pb-4">
            <h3 className="font-semibold">SINPE Móvil a tu entrenador</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>
                Hacé un SINPE Móvil al <strong className="text-ink">{trainer.sinpePhone}</strong> ({trainer.name}) por{" "}
                <strong className="text-ink">{formatCRC(amountDueCRC)}</strong>.
              </li>
              <li>Copiá el número de referencia del comprobante.</li>
              <li>Escribilo aquí abajo y enviá.</li>
            </ol>
            <SinpeForm token={token} />
          </div>
        </details>
      )}
    </>
  );

  let when: string | null = null;
  if (nextSession) {
    const d = diffDays(t, nextSession.date);
    when = d === 0 ? "Hoy" : d === 1 ? "Mañana" : `${weekdayName(nextSession.date)} ${longDate(nextSession.date)}`;
    when = when.charAt(0).toUpperCase() + when.slice(1);
  }

  return (
    <>
      {pago === "ok" && (
        <p role="status" className="rounded-2xl bg-pos/10 px-4 py-3 font-medium text-pos">
          ¡Pago recibido! Gracias.
        </p>
      )}
      {pago === "rechazado" && (
        <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 font-medium text-neg">
          El pago fue rechazado. Probá de nuevo o usá otro método.
        </p>
      )}

      <section className={`${card} p-6`} aria-label="Tu pago">
        <p className="text-sm text-muted">{plan.kind === "monthly" ? "Próximo pago" : plan.name}</p>
        <p className="mt-1 text-4xl font-bold leading-tight tracking-tight">
          {plan.kind === "monthly"
            ? nextPaymentDate
              ? longDate(nextPaymentDate)
              : "Sin fecha"
            : left === 1
              ? "Te queda 1 sesión"
              : `Te quedan ${left} sesiones`}
        </p>
        <p className={`mt-3 inline-flex rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset ${TONE[st.tone]}`}>{st.text}</p>
        {plan.kind === "monthly" && (
          <p className="mt-3 text-sm text-muted">
            {client.paidThrough ? `Cubierto hasta ${formatDate(client.paidThrough)}` : "Todavía no has pagado"} · {plan.name}
          </p>
        )}
        {owes && (
          <p className="mt-4 text-sm text-muted">
            Monto a pagar <strong className="ml-1 text-xl font-bold tabular-nums text-ink">{formatCRC(amountDueCRC)}</strong>
          </p>
        )}
        {!pendingPayment && status === "al_dia" && (
          <p className="mt-3 text-xs text-muted">Estás al día; podés adelantar tu pago si querés.</p>
        )}
      </section>

      {pendingPayment ? (
        <section
          role="status"
          aria-label="Pago por confirmar"
          className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm font-medium text-warn"
        >
          Ya reportaste un SINPE de {formatCRC(pendingPayment.amountCRC)} el {formatDateTimeCR(pendingPayment.createdAt)}. Tu
          entrenador lo está revisando.
        </section>
      ) : owes ? (
        <section className="space-y-3" aria-label="Formas de pago">
          <h2 className="text-lg font-semibold">Pagá</h2>
          {options}
        </section>
      ) : (
        <details className="group rounded-2xl border border-line bg-surface">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center px-4 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            Adelantar pago
          </summary>
          <div className="space-y-3 px-4 pb-4">{options}</div>
        </details>
      )}

      <section aria-labelledby="sec-next" className={`${card} p-5`}>
        <h2 id="sec-next" className="text-sm text-muted">
          Próxima sesión
        </h2>
        {nextSession && when ? (
          <>
            <p className="mt-1 text-xl font-semibold">
              {when} · {nextSession.start}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <IconPin className="h-4 w-4 shrink-0" />
              {nextSession.location}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">Todavía no tenés sesiones agendadas.</p>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">Tus pagos</h2>
        {payments.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Todavía no hay pagos registrados.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {payments.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <span className="block font-medium">{formatCRC(p.amountCRC)}</span>
                  <span className="block text-xs text-muted">
                    {formatDateTimeCR(p.createdAt)} · {METHOD_LABEL[p.method]}
                  </span>
                </span>
                <PaymentStatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
