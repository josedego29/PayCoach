import type { ClientStatus, PaymentStatus } from "@/lib/domain/types";
import { STATUS_LABEL } from "@/lib/format";

const STYLES: Record<ClientStatus, string> = {
  al_dia: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  por_vencer: "bg-amber-100 text-amber-900 ring-amber-300",
  vencido: "bg-red-100 text-red-900 ring-red-300",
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
  paid: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  pending_confirmation: "bg-amber-100 text-amber-900 ring-amber-300",
  failed: "bg-red-100 text-red-900 ring-red-300",
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${PAYMENT_STYLE[status]}`}>
      {PAYMENT_LABEL[status]}
    </span>
  );
}
