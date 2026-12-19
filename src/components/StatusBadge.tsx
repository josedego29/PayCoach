import type { ClientStatus, PaymentStatus } from "@/lib/domain/types";
import { STATUS_LABEL } from "@/lib/format";

const STYLES: Record<ClientStatus, string> = {
  al_dia: "bg-pos/15 text-pos ring-pos/30",
  por_vencer: "bg-warn/15 text-warn ring-warn/30",
  vencido: "bg-neg/15 text-neg ring-neg/30",
};

export function StatusBadge({ status, large = false }: { status: ClientStatus; large?: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ring-1 ring-inset ${STYLES[status]} ${
        large ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-xs"
      }`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  paid: "Pagado",
  pending_confirmation: "Por confirmar",
  failed: "Fallido",
};
const PAYMENT_STYLE: Record<PaymentStatus, string> = {
  paid: "bg-pos/15 text-pos ring-pos/30",
  pending_confirmation: "bg-warn/15 text-warn ring-warn/30",
  failed: "bg-neg/15 text-neg ring-neg/30",
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${PAYMENT_STYLE[status]}`}>
      {PAYMENT_LABEL[status]}
    </span>
  );
}
