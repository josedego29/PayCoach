// Contrato de dominio de PayCoach (demo). Lo define el agente de decisiones.
// No cambiar nombres ni formas sin acordarlo: UI y backend programan contra esto.

/** Montos en colones enteros. El colón no usa céntimos en la práctica. */
export type Colones = number;

/** Fecha de calendario en Costa Rica, formato YYYY-MM-DD. */
export type ISODate = string;

/** Fecha y hora ISO 8601 completa. */
export type ISODateTime = string;

/**
 * Plan gratis: hasta 3 clientes, solo SINPE manual, recordatorios incluidos.
 * Plan pagado: clientes ilimitados, tarjeta y SINPE automático vía pasarela.
 * (Decisión del plan: separar por cantidad de clientes, no por funciones.)
 */
export type TrainerTier = "free" | "paid";

export const FREE_TIER_CLIENT_LIMIT = 3;

export interface Trainer {
  id: string;
  name: string;
  /** Número SINPE Móvil personal, formato "8888-8888". Usado en SINPE manual. */
  sinpePhone: string;
  tier: TrainerTier;
  /**
   * ID de la cuenta conectada del entrenador en la pasarela (modelo marketplace).
   * La plataforma cobra "en nombre de" esta cuenta: el dinero nunca pasa por nosotros.
   * null en el plan gratis.
   */
  merchantAccountId: string | null;
}

/** monthly: mensualidad. sessions: paquete de N sesiones. */
export type PlanKind = "monthly" | "sessions";

export interface Plan {
  id: string;
  trainerId: string;
  name: string;
  kind: PlanKind;
  priceCRC: Colones;
  /** Solo para kind = "sessions". */
  sessionCount: number | null;
}

/**
 * card: cobro automático con tarjeta tokenizada en la pasarela.
 * sinpe_gateway: SINPE Móvil a la pasarela, confirmado por webhook.
 * sinpe_manual: SINPE al número del entrenador; el entrenador toca "Confirmar".
 */
export type PaymentMethod = "card" | "sinpe_gateway" | "sinpe_manual";

export interface Client {
  id: string;
  trainerId: string;
  name: string;
  /** WhatsApp en formato E.164, p. ej. "+50688887777". */
  whatsapp: string;
  planId: string;
  /** Token no adivinable para el enlace del cliente /c/[accessToken]. Sin cuenta ni contraseña. */
  accessToken: string;
  preferredMethod: PaymentMethod;
  /** Plan mensual: último día cubierto por el pago. null si nunca ha pagado. */
  paidThrough: ISODate | null;
  /** Plan de sesiones: sesiones que le quedan. null en plan mensual. */
  sessionsRemaining: number | null;
  /** IDs de la pasarela. Nunca guardamos números de tarjeta. */
  gatewayCustomerId: string | null;
  gatewaySubscriptionId: string | null;
  createdAt: ISODateTime;
}

/**
 * al_dia: cubierto por más de 3 días (o más de 1 sesión).
 * por_vencer: vence en 0 a 3 días (o queda 1 sesión).
 * vencido: paidThrough < hoy, nunca pagó, o 0 sesiones.
 */
export type ClientStatus = "al_dia" | "por_vencer" | "vencido";

export const DUE_SOON_DAYS = 3;

export type PaymentStatus = "pending_confirmation" | "paid" | "failed";

export interface Payment {
  id: string;
  trainerId: string;
  clientId: string;
  amountCRC: Colones;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Referencia SINPE (manual o de pasarela) o ID de cargo de la pasarela. */
  reference: string;
  /** Desglose simulado del cargo de pasarela. null en SINPE manual. */
  fees: PaymentFees | null;
  createdAt: ISODateTime;
  confirmedAt: ISODateTime | null;
}

export interface PaymentFees {
  gatewayFeeCRC: Colones;
  platformFeeCRC: Colones;
  netToTrainerCRC: Colones;
}

export type ReminderKind = "upcoming" | "due_today" | "overdue";

export interface Reminder {
  id: string;
  trainerId: string;
  clientId: string;
  kind: ReminderKind;
  /** E.164 */
  to: string;
  body: string;
  /** Fecha (CR) en que se envió; sirve para no mandar dos el mismo día. */
  sentOn: ISODate;
  providerMessageId: string;
  /** true si lo mandó el cron; false si el entrenador tocó "Enviar recordatorio". */
  automatic: boolean;
}

/** Fila de la lista de pendientes del entrenador. */
export interface PendingItem {
  client: Client;
  plan: Plan;
  status: Exclude<ClientStatus, "al_dia">;
  /** Días de atraso (>0) o días que faltan (<=0). null para planes de sesiones. */
  daysOverdue: number | null;
  amountDueCRC: Colones;
  lastReminder: Reminder | null;
}

// ---------- v3: agenda, rutinas, medidas y ajustes (datos simulados del demo) ----------

/** 0 = domingo … 6 = sábado (como Date.getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Horario fijo semanal de un cliente con su entrenador. */
export interface ScheduleSlot {
  id: string;
  trainerId: string;
  clientId: string;
  weekday: Weekday;
  /** "HH:MM" 24 h, hora de Costa Rica. */
  start: string;
  durationMin: number;
  /** Texto corto: "Gimnasio Sabana", "Parque La Paz", "Virtual". */
  location: string;
}

/** Fila de la agenda de hoy del entrenador. */
export interface AgendaItem {
  slot: ScheduleSlot;
  client: Client;
  status: ClientStatus;
  /** "HH:MM" */
  end: string;
  /** Según la hora actual (reloj del demo): ya pasó, en curso o próxima. */
  timing: "past" | "now" | "upcoming";
}

export interface RoutineExercise {
  /** ID del ejercicio en la biblioteca (free-exercise-db), o null en rutinas de la semilla antiguas. */
  exerciseId: string | null;
  /** Nombre en español para mostrar. */
  name: string;
  /** "4 × 10", "3 × 45 s", "20 min". */
  prescription: string;
  note: string | null;
}

export interface Routine {
  id: string;
  trainerId: string;
  clientId: string;
  /** "Día A — Tren inferior" */
  name: string;
  /** Días sugeridos, p. ej. [1, 4]. */
  weekdays: Weekday[];
  exercises: RoutineExercise[];
}

export interface Measurement {
  id: string;
  clientId: string;
  date: ISODate;
  weightKg: number;
  bodyFatPct: number | null;
  waistCm: number | null;
}

export interface ClientSettings {
  clientId: string;
  /** Recordatorios de pago por WhatsApp. */
  paymentReminders: boolean;
  /** Aviso el día antes de cada sesión. */
  sessionReminders: boolean;
  preferredMethod: PaymentMethod;
}

/** Total cobrado por mes (para la tendencia del panel). */
export interface MonthTotal {
  /** YYYY-MM */
  month: string;
  totalCRC: Colones;
}

// ---------- v4: biblioteca de ejercicios y rutinas asignadas por el coach ----------

export type ExerciseCategory = "fuerza" | "estiramiento" | "cardio" | "pliometria";
export type ExerciseLevel = "principiante" | "intermedio";

/**
 * Ejercicio de la biblioteca. Textos derivados de free-exercise-db (Unlicense, dominio público),
 * traducidos al español. SIN imágenes: las del dataset no son de dominio público.
 */
export interface LibraryExercise {
  /** ID original del dataset, p. ej. "Barbell_Squat". */
  id: string;
  nameEs: string;
  nameEn: string;
  category: ExerciseCategory;
  /** Equipo en español: "Peso corporal", "Mancuernas", "Barra", "Polea", "Máquina", "Kettlebell", "Bandas". */
  equipment: string;
  level: ExerciseLevel;
  /** Grupo muscular principal en español (ver MUSCLE_GROUPS). */
  muscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  /** Pasos en español. */
  instructions: string[];
  /** Video precargado (verificado por oEmbed), o null si no se encontró uno confiable. */
  video: ExerciseVideo | null;
}

export const MUSCLE_GROUPS = [
  "Pecho",
  "Espalda",
  "Hombros",
  "Bíceps",
  "Tríceps",
  "Antebrazos",
  "Abdomen",
  "Zona lumbar",
  "Glúteos",
  "Cuádriceps",
  "Isquiotibiales",
  "Pantorrillas",
  "Aductores",
  "Abductores",
  "Trapecio",
  "Cuello",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** Ejercicio dentro de una rutina que arma el coach. */
export interface RoutineExerciseInput {
  exerciseId: string;
  sets: number;
  /** "10", "8-12", "45 s", "AMRAP". */
  reps: string;
  restSec: number | null;
  note: string | null;
}

export interface RoutineInput {
  name: string;
  weekdays: Weekday[];
  exercises: RoutineExerciseInput[];
}

// ---------- v5: videos de YouTube por ejercicio ----------

/**
 * Video de YouTube. Se muestra SOLO con el reproductor oficial
 * (iframe https://www.youtube-nocookie.com/embed/{youtubeId}); nunca se descarga ni se aloja.
 */
export interface ExerciseVideo {
  /** 11 caracteres [A-Za-z0-9_-]. */
  youtubeId: string;
  /** Título según oEmbed (o null si lo pegó el coach y no se verificó). */
  title: string | null;
  /** Canal según oEmbed (author_name), o "Agregado por el coach". */
  channel: string;
  source: "precargado" | "coach";
}
