// Banco de mensajes de Flexivo para el coach (felicitaciones y recordatorios).
// {nombre} se reemplaza por el primer nombre del cliente. Español de Costa Rica, con voseo.

import type { MessageKind, MessageTemplate } from "@/lib/domain/types";
import type { SuggestionContext } from "@/lib/domain/logic";

export interface BankTemplate extends MessageTemplate {
  /** Si está, la plantilla solo calza con ese momento (p. ej. "half" = mitad del paquete). */
  fit?: SuggestionContext;
}

export const MESSAGE_BANK: BankTemplate[] = [
  { id: "bank_fel_mitad", trainerId: null, kind: "felicitacion", fit: "half", text: "¡Ya pasaste la mitad del paquete, {nombre}! Seguí así, vas muy bien." },
  { id: "bank_fel_completo", trainerId: null, kind: "felicitacion", fit: "complete", text: "¡Completaste tu paquete, {nombre}! Excelente trabajo. ¿Renovamos para seguir avanzando?" },
  { id: "bank_fel_constancia", trainerId: null, kind: "felicitacion", text: "¡Qué constancia, {nombre}! Así se logran los resultados." },
  { id: "bank_fel_esfuerzo", trainerId: null, kind: "felicitacion", text: "¡Muy bien, {nombre}! Tu esfuerzo está dando frutos." },
  { id: "bank_fel_orgullo", trainerId: null, kind: "felicitacion", text: "Orgulloso de tu progreso, {nombre}. ¡Seguí con todo!" },
  { id: "bank_fel_volando", trainerId: null, kind: "felicitacion", text: "¡Vas volando, {nombre}! Cada sesión suma. Gracias por el esfuerzo." },
  { id: "bank_fel_racha", trainerId: null, kind: "felicitacion", text: "¡Buena racha, {nombre}! No la soltés." },
  { id: "bank_rec_extranamos", trainerId: null, kind: "recordatorio", fit: "ayer", text: "Te extrañamos ayer, {nombre}. ¿Agendamos otra sesión esta semana?" },
  { id: "bank_rec_todo_bien", trainerId: null, kind: "recordatorio", text: "Hola {nombre}, ¿todo bien? Cuando podás, agendá otra sesión y retomamos." },
  { id: "bank_rec_ritmo", trainerId: null, kind: "recordatorio", text: "{nombre}, no pierdas el ritmo. Entrá a la app y agendá tu próxima sesión." },
  { id: "bank_rec_espacios", trainerId: null, kind: "recordatorio", text: "¿Cómo estás, {nombre}? Hay espacios libres esta semana, ¡apartá el tuyo!" },
  { id: "bank_rec_retomar", trainerId: null, kind: "recordatorio", text: "{nombre}, una sesión corta es mejor que ninguna. ¿Nos vemos pronto?" },
];

export function bankTemplates(kind?: MessageKind): BankTemplate[] {
  return MESSAGE_BANK.filter((t) => !kind || t.kind === kind);
}

/** Reemplaza {nombre}. */
export function fillTemplate(text: string, firstName: string): string {
  return text.replace(/\{nombre\}/g, firstName);
}

/** Quita el campo interno `fit` para devolver un MessageTemplate del contrato. */
export function toTemplate(t: BankTemplate): MessageTemplate {
  return { id: t.id, trainerId: t.trainerId, kind: t.kind, text: t.text };
}
