import { clientLinkUrl, formatCRC, formatDate } from "@/lib/format";
import type { Client, ISODate, Plan, ReminderKind, Trainer } from "@/lib/domain/types";

const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? full;

/** Mensaje de utilidad, corto, con voseo y enlace absoluto al portal del cliente. */
export function reminderBody(input: {
  kind: ReminderKind;
  client: Client;
  plan: Plan;
  trainer: Trainer;
}): string {
  const { kind, client, plan, trainer } = input;
  const name = firstName(client.name);
  const coach = firstName(trainer.name);
  const amount = formatCRC(plan.priceCRC);
  const link = clientLinkUrl(client.accessToken);

  if (plan.kind === "sessions") {
    return kind === "upcoming"
      ? `Hola ${name}, te queda 1 sesión de tu paquete con ${coach}. Renovalo (${amount}) aquí: ${link}`
      : `Hola ${name}, ya usaste todas las sesiones de tu paquete con ${coach}. Renovalo (${amount}) aquí: ${link}`;
  }

  const date: ISODate = client.paidThrough ?? "";
  const when = date ? formatDate(date.slice(0, 10)).slice(0, 5) : "";
  switch (kind) {
    case "upcoming":
      return `Hola ${name}, tu mensualidad con ${coach} (${amount}) vence el ${when}. Pagá aquí: ${link}`;
    case "due_today":
      return `Hola ${name}, tu mensualidad con ${coach} (${amount}) vence hoy, ${when}. Pagá aquí: ${link}`;
    case "overdue":
      return when
        ? `Hola ${name}, tu mensualidad con ${coach} (${amount}) venció el ${when}. Pagá aquí: ${link}`
        : `Hola ${name}, tu mensualidad con ${coach} (${amount}) está pendiente. Pagá aquí: ${link}`;
  }
}
