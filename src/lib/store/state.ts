// Forma del estado de la demo (v10) que se guarda en localStorage.

import type {
  Client,
  ClientPackage,
  ExerciseVideo,
  FavoriteRoutine,
  HHMM,
  LibraryExercise,
  Measurement,
  MessageTemplate,
  PackageOffer,
  Payment,
  PaymentKind,
  RoutineExerciseInput,
  SentMessage,
  Session,
  Trainer,
  TrainerSettings,
  Weekday,
  Colones,
  WeightLog,
  ISODate,
  BlockedDay,
  RecurringSlot,
} from "@/lib/domain/types";

/** Rutina guardada: solo los RoutineExerciseInput; nombre, pasos y video se resuelven al leer. */
export interface StoredRoutine {
  id: string;
  trainerId: string;
  clientId: string;
  name: string;
  weekdays: Weekday[];
  exercises: RoutineExerciseInput[];
  fromFavoriteId: string | null;
}

/** Sesión guardada. `fromRecurring`: id del horario fijo que la agendó sola. */
export type StoredSession = Session & { fromRecurring?: string };

/** Fecha que el horario fijo ya no debe volver a agendar (se canceló o se movió). */
export interface RecurringSkip {
  slotId: string;
  date: ISODate;
}

/** Qué compra liquida un cobro con tarjeta (se aplica cuando llega el webhook). */
export interface CardIntent {
  kind: PaymentKind;
  offerId: string | null;
}

/**
 * Membresía de Flexivo del coach (simulada). La cobertura actual termina en
 * addMonths(anchor, periods): con periods = 0 es el fin de la prueba gratis.
 */
export interface StoredMembership {
  trialStartedOn: ISODate;
  trialEndsOn: ISODate;
  anchor: ISODate;
  /** Meses cobrados desde `anchor`. */
  periods: number;
  /** La cobertura terminó sin cobro: queda vencida hasta que pague. */
  lapsed: boolean;
  cardLast4: string | null;
  cancelAtPeriodEnd: boolean;
  /** Más nuevo primero. */
  history: { date: ISODate; amountUSD: number; status: "pagado" }[];
}

/** Un reagendado hecho por el cliente; `date` es el día en que hizo el cambio. */
export interface RescheduleRecord {
  id: string;
  clientId: string;
  sessionId: string;
  date: ISODate;
}

export interface StoreState {
  trainer: Trainer;
  settings: TrainerSettings;
  offers: PackageOffer[];
  extraSessionPriceCRC: Colones;
  clients: Client[];
  packages: ClientPackage[];
  payments: Payment[];
  sessions: StoredSession[];
  sentMessages: SentMessage[];
  /** Mensajes propios del coach (PRO). */
  customTemplates: MessageTemplate[];
  /** Plantilla elegida por sugerencia: id de sugerencia → id de plantilla. */
  suggestionPicks: Record<string, string>;
  membership: StoredMembership;
  reschedules: RescheduleRecord[];
  blockedDays: BlockedDay[];
  recurringSlots: RecurringSlot[];
  recurringSkips: RecurringSkip[];
  /** "Mantener horario": por cliente, "fecha hora" de la última sesión fija vista; las faltas se cuentan después. */
  recurringDismissed: Record<string, string>;
  routines: StoredRoutine[];
  favorites: FavoriteRoutine[];
  customExercises: LibraryExercise[];
  /** Videos que pegó el coach: id de ejercicio → video. */
  exerciseVideos: Record<string, ExerciseVideo>;
  measurements: Measurement[];
  weightLogs: WeightLog[];
  clockOffsetDays: number;
  frozenTime: HHMM | null;
  activeClientId: string;
  processedEvents: Set<string>;
  cardIntents: Record<string, CardIntent>;
}

export const STORAGE_KEY = "flexivo-demo-v10";
export const STORAGE_VERSION = 10;

export function newId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}
