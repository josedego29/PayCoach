import type { Membership } from "@/lib/domain/types";
import { formatCRC, formatDate } from "@/lib/format";

export const MEMBERSHIP_LABEL: Record<Membership["status"], string> = { prueba: "Prueba gratis", activa: "Activa", vencida: "Vencida" };

function days(a: string, b: string): number {
  return Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));
}

/** Estado, días que quedan (con barra, en prueba) y precio de ejemplo de la membresía. */
export function MembershipSummary({ m }: { m: Membership }) {
  const total = days(m.trialStartedOn, m.trialEndsOn);
  return (
    <>
      <p className={`font-display text-2xl font-bold ${m.status === "vencida" ? "text-neg" : "text-ink"}`}>{MEMBERSHIP_LABEL[m.status]}</p>
      {m.status === "prueba" && (
        <>
          <p className="mt-1 text-sm font-semibold">
            {m.trialDaysLeft === 1 ? "Queda 1 día" : `Quedan ${m.trialDaysLeft} días`} · hasta el {formatDate(m.trialEndsOn)}
          </p>
          <div className="mt-2 h-2.5 rounded-full bg-track" role="img" aria-label={`Quedan ${m.trialDaysLeft} de ${total} días de prueba`}>
            <div className="h-2.5 rounded-full bg-accent" style={{ width: `${Math.min(100, Math.round((m.trialDaysLeft / total) * 100))}%` }} />
          </div>
        </>
      )}
      {m.status === "activa" && m.nextChargeOn && !m.cancelAtPeriodEnd && <p className="mt-1 text-sm">Próximo cobro: {formatDate(m.nextChargeOn)}</p>}
      {m.status === "vencida" && <p className="mt-1 text-sm text-muted">Activala para seguir usando Flexivo.</p>}
      {m.cancelAtPeriodEnd && m.status !== "vencida" && <p className="mt-1 text-sm font-semibold text-warn">No se va a renovar.</p>}
      <p className="mt-3 text-sm">
        <span className="font-display text-lg font-semibold">{formatCRC(m.priceCRC)}</span>
        <span className="text-muted">/mes · precio de ejemplo</span>
      </p>
    </>
  );
}
