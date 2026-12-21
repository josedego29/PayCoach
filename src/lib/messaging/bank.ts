// Banco de mensajes de Flexivo (felicitaciones y recordatorios), escritos en primera persona
// como si los mandara el coach.
// {nombre} se reemplaza por el primer nombre del cliente. Español de Costa Rica, con voseo.

import type { MessageKind, MessageTemplate } from "@/lib/domain/types";
import type { SuggestionContext } from "@/lib/domain/logic";

export interface BankTemplate extends MessageTemplate {
  /** Si está, la plantilla solo calza con ese momento (p. ej. "half" = mitad del paquete). */
  fit?: SuggestionContext;
}

export const MESSAGE_BANK: BankTemplate[] = [
  { id: "bank_fel_mitad", trainerId: null, kind: "felicitacion", fit: "half", text: "¡Ya pasaste la mitad del paquete, {nombre}! Estoy muy orgulloso de vos, seguí así." },
  { id: "bank_fel_completo", trainerId: null, kind: "felicitacion", fit: "complete", text: "¡Completaste tu paquete, {nombre}! Me encantó acompañarte. ¿Renovamos y seguimos avanzando?" },
  { id: "bank_fel_constancia", trainerId: null, kind: "felicitacion", text: "¡Qué constancia, {nombre}! Me alegra un montón verte llegar." },
  { id: "bank_fel_esfuerzo", trainerId: null, kind: "felicitacion", text: "¡Muy bien, {nombre}! Estoy viendo cómo tu esfuerzo da frutos." },
  { id: "bank_fel_orgullo", trainerId: null, kind: "felicitacion", text: "Estoy orgulloso de tu progreso, {nombre}. ¡Seguí con todo!" },
  { id: "bank_fel_volando", trainerId: null, kind: "felicitacion", text: "¡Vas volando, {nombre}! Gracias por el esfuerzo que me ponés en cada sesión." },
  { id: "bank_fel_racha", trainerId: null, kind: "felicitacion", text: "¡Buena racha, {nombre}! No la soltés, que yo te acompaño." },
  { id: "bank_rec_extranamos", trainerId: null, kind: "recordatorio", fit: "ayer", text: "Te extrañé ayer, {nombre}. ¿Agendamos otra sesión esta semana?" },
  { id: "bank_rec_todo_bien", trainerId: null, kind: "recordatorio", text: "Hola {nombre}, ¿todo bien? Cuando podás, agendá otra sesión y retomamos." },
  { id: "bank_rec_ritmo", trainerId: null, kind: "recordatorio", text: "{nombre}, no perdás el ritmo. Agendá tu próxima sesión en la app y te espero." },
  { id: "bank_rec_espacios", trainerId: null, kind: "recordatorio", text: "¿Cómo estás, {nombre}? Tengo espacios libres esta semana, ¡apartá el tuyo!" },
  { id: "bank_rec_retomar", trainerId: null, kind: "recordatorio", text: "{nombre}, prefiero verte en una sesión corta que no verte. ¿Nos vemos pronto?" },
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
