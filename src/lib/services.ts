// Fachada de servicios de Flexivo (v6): lo ÚNICO que la UI importa de src/lib (junto con
// domain/types y format). Contrato fijado por el agente de decisiones: el backend implementa
// los cuerpos, la UI programa contra estas firmas. No cambiar firmas sin acordarlo.
//
// Toda función que recibe trainerId filtra por él (simula el RLS de Supabase).
// Las funciones del cliente reciben su accessToken y solo ven sus propios datos.
// Errores: siempre `Error` con un mensaje en español, voseo, listo para mostrar en un toast.
//
// Reloj: "ahora" = reloj del dispositivo + desfase de días del modo Demo, con la hora
// opcionalmente congelada (setDemoTime) para presentar. Hora de Costa Rica.

import type {
  AgendaEntry,
  Attendance,
  Client,
  ClientPackage,
  ClientStatus,
  ClientSummary,
  Colones,
  CoachNotification,
  DashboardSummary,
  ExerciseVideo,
  FavoriteRoutine,
  FreeSlot,
  Goal,
  HHMM,
  ISODate,
  LibraryExercise,
  MeasureSeries,
  MessageKind,
  MessageSuggestion,
  MessageTemplate,
  MuscleGroup,
  NewExerciseInput,
  PackageOffer,
  PackageProgress,
  Payment,
  PaymentMethod,
  Routine,
  RoutineInput,
  SentMessage,
  Trainer,
  TrainerSettings,
} from "@/lib/domain/types";

const pending = (): never => {
  throw new Error("Pendiente de implementar");
};

// ---------- Estado y reloj (modo Demo) ----------

/** Suscribe a cambios del estado (para useSyncExternalStore). */
export function subscribe(listener: () => void): () => void { void listener; return pending(); }
/** Cambia en cada mutación (snapshot para useSyncExternalStore). */
export function getStoreVersion(): number { return pending(); }

/** Ahora (reloj de la demo). */
export function now(): Date { return pending(); }
/** Hoy en Costa Rica, con el desfase de la demo. */
export function today(): ISODate { return pending(); }
/** "Pasar el tiempo": +1, +7, +30 días. Error si no es entero positivo. */
export function advanceDemoClock(days: number): ISODate { void days; return pending(); }
/** Congela la hora del día para presentar ("07:10"), o null para usar la hora real. */
export function setDemoTime(time: HHMM | null): void { void time; return pending(); }
/** Hora congelada, o null si se usa la real. */
export function getDemoTime(): HHMM | null { return pending(); }
/** Restablece los datos de ejemplo, el reloj y la hora real. */
export function resetDemo(): void { return pending(); }

/** Modo Demo: "Simular cobro con tarjeta". Cobra con tarjeta la renovación del primer cliente vencido o pendiente que tenga tarjeta (pasa por la pasarela simulada con webhook firmado). Devuelve qué pasó para el toast, o null si no hay a quién cobrar. */
export function demoSimulateCardCharge(): Promise<{ clientName: string; amountCRC: Colones } | null> { return pending(); }
/** Modo Demo: "Simular SINPE recibido". Un cliente pendiente o vencido sin SINPE en curso reporta su SINPE (queda "SINPE por confirmar"). null si no hay a quién. */
export function demoSimulateSinpe(): { clientName: string; amountCRC: Colones } | null { return pending(); }

// ---------- Identidad de la demo ----------

/** El coach de la demo (Andrés). "Soy coach" entra con este id. */
export function getDemoTrainerId(): string { return pending(); }
/** Token del cliente activo en este dispositivo; por defecto el de Valeria Mora. */
export function getActiveClientToken(): string { return pending(); }
/** Cambia el cliente que se ve en "Soy cliente" (modo Demo). Error si el token no existe. */
export function setActiveClientToken(accessToken: string): void { void accessToken; return pending(); }
/** Clientes de la demo para cambiar de vista. */
export function listDemoClients(): { accessToken: string; name: string; status: ClientStatus }[] { return pending(); }

// ---------- Coach: perfil y ajustes ----------

export function getTrainer(trainerId: string): Trainer | null { void trainerId; return pending(); }
export function getTrainerSettings(trainerId: string): TrainerSettings { void trainerId; return pending(); }
/** Actualiza ajustes. askAttendanceAfterMin: 0–120. Devuelve los ajustes nuevos. */
export function updateTrainerSettings(
  trainerId: string,
  patch: Partial<Omit<TrainerSettings, "trainerId">>,
): TrainerSettings { void trainerId; void patch; return pending(); }

// ---------- Coach: panel, agenda y asistencia ----------

export function getDashboard(trainerId: string): DashboardSummary { void trainerId; return pending(); }
/** Agenda de hoy ordenada por hora. */
export function listTodayAgenda(trainerId: string): AgendaEntry[] { void trainerId; return pending(); }
/**
 * Marca o corrige la asistencia. Solo si la sesión ya empezó (Error si no).
 * "asistio" suma a la racha; "no_asistio" descuenta solo si el ajuste del cliente (o del
 * coach) lo indica. "sin_marcar" deshace la marca.
 */
export function markAttendance(trainerId: string, sessionId: string, attendance: Attendance): void {
  void trainerId; void sessionId; void attendance; return pending();
}

// ---------- Coach: clientes ----------

export type ClientFilter = ClientStatus | "todos";

/** Clientes del coach (ordenados como el diseño: al día, luego pendientes, luego vencidos; por nombre). */
export function listClients(trainerId: string, filter?: ClientFilter): ClientSummary[] { void trainerId; void filter; return pending(); }
/** Conteos para los chips de filtro. */
export function countClients(trainerId: string): Record<ClientFilter, number> { void trainerId; return pending(); }
export function getClientSummary(trainerId: string, clientId: string): ClientSummary | null { void trainerId; void clientId; return pending(); }

export interface CreateClientInput {
  name: string;
  /** Se normaliza a E.164 (+506…). */
  whatsapp: string;
  goal: Goal;
  /** Paquete inicial; se registra como pagado con el método indicado. */
  offerId: string;
  method: PaymentMethod;
}
/** Error si nombre vacío, WhatsApp inválido u oferta inexistente. */
export function createClient(trainerId: string, input: CreateClientInput): Client { void trainerId; void input; return pending(); }
/** Ajuste por cliente "Descontar sesión si no asiste" (null = usa el del coach). */
export function setClientDeductOnNoShow(trainerId: string, clientId: string, value: boolean | null): void {
  void trainerId; void clientId; void value; return pending();
}

// ---------- Coach: pagos ----------

export function listPayments(trainerId: string, clientId?: string): Payment[] { void trainerId; void clientId; return pending(); }
/** SINPE por confirmar (con nombre del cliente). */
export function listAwaitingSinpe(trainerId: string): { payment: Payment; clientName: string }[] { void trainerId; return pending(); }
/** El coach confirma el SINPE: el pago pasa a "paid" y el paquete a "pagado". */
export function confirmSinpe(trainerId: string, paymentId: string): Payment { void trainerId; void paymentId; return pending(); }
/** El coach rechaza el SINPE (no llegó): pago "failed", el paquete pendiente se descarta. */
export function rejectSinpe(trainerId: string, paymentId: string): Payment { void trainerId; void paymentId; return pending(); }
/** Total cobrado en un mes YYYY-MM (pagos "paid" confirmados ese mes). */
export function monthTotal(trainerId: string, month: string): Colones { void trainerId; void month; return pending(); }
/** CSV del mes para contabilidad (mismas columnas que v5, más "Tipo"). Error si el mes no es YYYY-MM. */
export function monthlyReportCsv(trainerId: string, month: string): string { void trainerId; void month; return pending(); }

// ---------- Coach: paquetes que vende ----------

export function listPackageOffers(trainerId: string): PackageOffer[] { void trainerId; return pending(); }
/** Precio de la sesión extra del coach. */
export function getExtraSessionPrice(trainerId: string): Colones { void trainerId; return pending(); }
/** Edita una oferta. Validaciones: sesiones 1–50, perWeek null o 1–7, semanas 1–26, precio 1.000–2.000.000. */
export function updatePackageOffer(
  trainerId: string,
  offerId: string,
  patch: Partial<Omit<PackageOffer, "id" | "trainerId">>,
): PackageOffer { void trainerId; void offerId; void patch; return pending(); }

// ---------- Coach: mensajes ----------

/** Sugerencias de hoy (felicitación al cumplir hitos, recordatorio tras una falta). Incluye las ya enviadas, marcadas con `sent`. */
export function listMessageSuggestions(trainerId: string): MessageSuggestion[] { void trainerId; return pending(); }
/** "Enviar mensaje" (simulado: el cliente lo ve en su Inicio). Error si ya se envió. */
export function sendSuggestion(trainerId: string, suggestionId: string): SentMessage { void trainerId; void suggestionId; return pending(); }
/** "Otro mensaje": cambia a la siguiente plantilla del mismo tipo. */
export function nextSuggestionText(trainerId: string, suggestionId: string): MessageSuggestion { void trainerId; void suggestionId; return pending(); }
/** Banco de mensajes (de Flexivo + propios del coach). */
export function listMessageTemplates(trainerId: string, kind?: MessageKind): MessageTemplate[] { void trainerId; void kind; return pending(); }
/** Mensaje propio. Requiere PRO (prueba activada); Error "Los mensajes propios son de Flexivo PRO." si no. Texto 5–200 caracteres. */
export function addMessageTemplate(trainerId: string, kind: MessageKind, text: string): MessageTemplate {
  void trainerId; void kind; void text; return pending();
}

// ---------- Coach: notificaciones ----------

/** Más nuevas primero. */
export function listNotifications(trainerId: string): CoachNotification[] { void trainerId; return pending(); }

// ---------- Coach: rutinas, favoritas y biblioteca ----------

export function listClientRoutines(trainerId: string, clientId: string): Routine[] { void trainerId; void clientId; return pending(); }
export function getRoutineInput(trainerId: string, routineId: string): RoutineInput | null { void trainerId; void routineId; return pending(); }
/**
 * Valida (Error en español): nombre 1–60, 1–20 ejercicios existentes (biblioteca o del coach),
 * sets 1–10, reps 1–12 caracteres, restSec null o 0–600, días sin repetir.
 * options.favorite: también la guarda (o actualiza) como favorita con el mismo nombre.
 */
export function assignRoutine(
  trainerId: string,
  clientId: string,
  input: RoutineInput,
  options?: { favorite?: boolean; fromFavoriteId?: string | null },
): Routine { void trainerId; void clientId; void input; void options; return pending(); }
export function updateRoutine(
  trainerId: string,
  routineId: string,
  input: RoutineInput,
  options?: { favorite?: boolean },
): Routine { void trainerId; void routineId; void input; void options; return pending(); }
export function deleteRoutine(trainerId: string, routineId: string): void { void trainerId; void routineId; return pending(); }
/** true si la rutina tiene una favorita con su mismo nombre (estrella encendida en el editor). */
export function isRoutineFavorite(trainerId: string, routineId: string): boolean { void trainerId; void routineId; return pending(); }

export function listFavorites(trainerId: string): FavoriteRoutine[] { void trainerId; return pending(); }
export function getFavorite(trainerId: string, favoriteId: string): FavoriteRoutine | null { void trainerId; void favoriteId; return pending(); }
/** Crea una favorita. Sin PRO, máximo FREE_FAVORITES_LIMIT (Error explicando PRO). */
export function createFavorite(trainerId: string, input: RoutineInput): FavoriteRoutine { void trainerId; void input; return pending(); }
export function updateFavorite(trainerId: string, favoriteId: string, input: RoutineInput): FavoriteRoutine {
  void trainerId; void favoriteId; void input; return pending();
}
export function deleteFavorite(trainerId: string, favoriteId: string): void { void trainerId; void favoriteId; return pending(); }
/** "Asignar a [cliente]": copia la favorita como rutina del cliente. */
export function assignFavorite(trainerId: string, favoriteId: string, clientId: string): Routine {
  void trainerId; void favoriteId; void clientId; return pending();
}

export interface ExerciseFilter {
  query?: string;
  muscle?: MuscleGroup;
  equipment?: string;
}
/** 104 de la biblioteca + los creados por el coach; con el video que ve este coach. Orden por nombre. */
export function listExerciseLibrary(trainerId: string, filter?: ExerciseFilter): LibraryExercise[] { void trainerId; void filter; return pending(); }
export function getLibraryExercise(trainerId: string, exerciseId: string): LibraryExercise | null { void trainerId; void exerciseId; return pending(); }
export function listEquipmentOptions(trainerId: string): string[] { void trainerId; return pending(); }
/** Total de ejercicios disponibles para el coach (104 + propios). */
export function countLibrary(trainerId: string): number { void trainerId; return pending(); }
/** "Crear ejercicio nuevo". Nombre 2–60, al menos 1 paso, link de YouTube opcional (validado). */
export function createExercise(trainerId: string, input: NewExerciseInput): LibraryExercise { void trainerId; void input; return pending(); }
/** Link de YouTube por ejercicio (v5). Error "Ese link no es de YouTube". null o "" vuelve al precargado. */
export function setExerciseVideo(trainerId: string, exerciseId: string, url: string | null): ExerciseVideo | null {
  void trainerId; void exerciseId; void url; return pending();
}

// ---------- Cliente (por accessToken) ----------

export interface ClientHome {
  client: Client;
  coachName: string;
  summary: ClientSummary;
  /** Último mensaje del coach (felicitación o recordatorio), o null. */
  latestMessage: SentMessage | null;
  /** "Tus sesiones": la última pasada y las próximas dos. */
  sessions: AgendaEntry[];
  /** "Lun y Jue · 6:00 a. m." (según sus sesiones agendadas), o null. */
  scheduleLabel: string | null;
}
/** null si el token no es válido. */
export function getClientHome(accessToken: string): ClientHome | null { void accessToken; return pending(); }
/** Corazón en el mensaje del coach (alterna). */
export function toggleMessageLike(accessToken: string, messageId: string): void { void accessToken; void messageId; return pending(); }

/** Espacios libres del coach desde `from` por `days` días (sin los ocupados ni los que ya pasaron). */
export function listFreeSlots(accessToken: string, from: ISODate, days: number): FreeSlot[] {
  void accessToken; void from; void days; return pending();
}
/** Agenda una sesión. Error si no le quedan sesiones por agendar, si el espacio no está libre o ya pasó, o si el paquete no está pagado. */
export function bookSession(accessToken: string, date: ISODate, start: HHMM): AgendaEntry {
  void accessToken; void date; void start; return pending();
}

export interface ClientPackageView {
  client: Client;
  coachName: string;
  coachSinpe: string;
  pkg: ClientPackage | null;
  progress: PackageProgress | null;
  status: ClientStatus;
  offers: PackageOffer[];
  extraSessionPriceCRC: Colones;
  /** SINPE reportado y sin confirmar, o null: mientras exista no se ofrece pagar otra vez. */
  pendingPayment: Payment | null;
  payments: Payment[];
}
export function getClientPackage(accessToken: string): ClientPackageView | null { void accessToken; return pending(); }
export function setClientGoal(accessToken: string, goal: Goal): void { void accessToken; void goal; return pending(); }
/**
 * Comprar o renovar. method "card": cobro único a la tarjeta guardada (pasarela simulada,
 * webhook firmado): queda pagado al instante. method "sinpe": requiere sinpeReference (6–30
 * letras o números, no repetida); queda "SINPE por confirmar" hasta que el coach confirme.
 * Error si ya hay un pago por confirmar o si no tiene tarjeta guardada.
 * El paquete nuevo empieza hoy; si el actual tiene sesiones sin usar, se suman al nuevo.
 */
export function buyPackage(
  accessToken: string,
  offerId: string,
  method: PaymentMethod,
  sinpeReference?: string,
): Promise<Payment> { void accessToken; void offerId; void method; void sinpeReference; return pending(); }
/** "Sesión extra": suma 1 al paquete actual con cobro aparte a la tarjeta. Error si no hay paquete pagado. */
export function buyExtraSession(accessToken: string): Promise<Payment> { void accessToken; return pending(); }

/** Rutinas del cliente (con pasos y video resueltos). La "de hoy" primero si hay. */
export function listMyRoutines(accessToken: string): Routine[] { void accessToken; return pending(); }
/** Peso, cintura, pecho, brazo y muslo, un punto por mes. */
export function listMeasureSeries(accessToken: string): MeasureSeries[] { void accessToken; return pending(); }

export interface ClientSettingsPatch {
  paymentReminders?: boolean;
  preferredMethod?: PaymentMethod;
  /** "8888-0000" */
  sinpePhone?: string;
}
export function updateClientSettings(accessToken: string, patch: ClientSettingsPatch): Client {
  void accessToken; void patch; return pending();
}
