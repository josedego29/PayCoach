// Forma del estado de la demo (v7) que se guarda en localStorage.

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

/** Qué compra liquida un cobro con tarjeta (se aplica cuando llega el webhook). */
export interface CardIntent {
  kind: PaymentKind;
  offerId: string | null;
}

export interface StoreState {
  trainer: Trainer;
  settings: TrainerSettings;
  offers: PackageOffer[];
  extraSessionPriceCRC: Colones;
  clients: Client[];
  packages: ClientPackage[];
  payments: Payment[];
  sessions: Session[];
  sentMessages: SentMessage[];
  /** Mensajes propios del coach (PRO). */
  customTemplates: MessageTemplate[];
  /** Plantilla elegida con "Otro mensaje" por sugerencia: id de sugerencia → posición. */
  suggestionPicks: Record<string, number>;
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

export const STORAGE_KEY = "flexivo-demo-v7";
export const STORAGE_VERSION = 7;

export function newId(prefix: string): string {
  return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}
