// Contrato de dominio de Flexivo (demo, v6). Lo define el agente de decisiones.
// No cambiar nombres ni formas sin acordarlo: UI y backend programan contra esto.
//
// v6 = rediseño Flexivo: se vende por PAQUETE DE SESIONES con un solo cobro (no mensualidad),
// el cliente agenda en los espacios libres del coach, el coach marca asistencia, la racha
// cuenta sesiones asistidas, banco de mensajes del coach, rutinas favoritas, notificaciones.

/** Montos en colones enteros. */
export type Colones = number;

/** Fecha de calendario en Costa Rica, formato YYYY-MM-DD. */
export type ISODate = string;

/** Fecha y hora ISO 8601 completa. */
export type ISODateTime = string;

/** "HH:MM" 24 h, hora de Costa Rica. */
export type HHMM = string;

/** 0 = domingo … 6 = sábado (como Date.getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

// ---------- Coach ----------

export interface Trainer {
  id: string;
  name: string;
  /** "Entrenador personal" */
  title: string;
  /** Número SINPE Móvil del coach, "8888-0000". Los clientes le pagan ahí. */
  sinpePhone: string;
  /**
   * ID de la cuenta conectada en la pasarela (modelo marketplace): el dinero va directo al coach.
   * Simulado en la demo.
   */
  merchantAccountId: string;
}

/** Ajustes del coach (pantalla Ajustes y PRO). Se guardan en el almacén. */
export interface TrainerSettings {
  trainerId: string;
  /** Minutos después de terminar la sesión para preguntar asistencia (diseño: 10). */
  askAttendanceAfterMin: number;
  /** Valor por defecto para clientes nuevos y para los que no tienen ajuste propio. */
  deductOnNoShow: boolean;
  /** Aviso por WhatsApp si el cliente no paga (después de los avisos en la app). */
  whatsappOnOverdue: boolean;
  /**
   * Flexivo PRO activo (simulado). En la demo se prende con "Ver Flexivo PRO" o con el
   * interruptor Free/Pro del modo Demo. Lo que es solo PRO se muestra en Free con
   * "Disponible en Pro".
   */
  proTrial: boolean;
  /** Personalización de la app de sus clientes. v8: siempre se aplica (ya no hay Free). */
  branding: Branding;
  /** v8: cuántas sesiones puede reagendar cada cliente por mes calendario (0–10; por defecto 2). */
  clientReschedulesPerMonth: number;
  /**
   * v11: horas antes del inicio de la sesión en que el cliente ya no puede reagendarla desde la
   * app. Valores permitidos: RESCHEDULE_CUTOFF_OPTIONS. Por defecto 12.
   */
  rescheduleCutoffHours: number;
  /** v8: banco de mensajes: ids de plantillas que el coach quitó de la rotación de "Otro mensaje". */
  hiddenTemplateIds: string[];
  /** Horario fijo de espacios libres para que los clientes agenden. Diseño: 06:00, 07:30, 09:00, 10:30, 16:00, 17:30. */
  freeSlotTimes: HHMM[];
  /** Días de la semana en que atiende. Diseño: lunes a sábado. */
  workDays: Weekday[];
  /** Duración por defecto de cada sesión (60). */
  sessionMinutes: number;
}

// ---------- v7: Free / PRO y personalización ----------

/** Límites del plan Free (en PRO no hay límite). */
export const FREE_CLIENT_LIMIT = 10;
/** Planes de entrenamiento propios (pestaña Rutinas del coach) en Free. */
export const FREE_FAVORITES_LIMIT = 5;

/** Qué es solo PRO (para mostrar "Disponible en Pro"). */
export type ProFeature =
  | "clientes_ilimitados"
  | "personalizacion"
  | "rutinas_ilimitadas"
  | "ejercicios_propios"
  | "mensajes_propios"
  | "whatsapp_automatico"
  | "historial_pesos";

/** Colores de acento que el coach puede elegir para la app de sus clientes. */
export const ACCENT_PRESETS = {
  turquesa: { label: "Turquesa", hex: "#4FE0DC" },
  verde: { label: "Verde", hex: "#5EE38B" },
  azul: { label: "Azul", hex: "#6CB8FF" },
  violeta: { label: "Violeta", hex: "#B79CFF" },
  coral: { label: "Coral", hex: "#FF9A92" },
  ambar: { label: "Ámbar", hex: "#F6C766" },
} as const;
export type AccentKey = keyof typeof ACCENT_PRESETS;

export interface Branding {
  /**
   * v8: logo del coach como data URL (image/png, image/jpeg o image/webp), ya reducido en el
   * navegador a ≤ 256 px de lado y ≤ 150 KB. Se muestra pequeño en una esquina de los gráficos.
   * null = sin logo.
   */
  logoDataUrl: string | null;
  /** Nombre que ven sus clientes ("Andrés Fit"); null = su nombre. 2–30 caracteres. */
  businessName: string | null;
  accent: AccentKey;
  /** Frase corta de bienvenida en el Inicio del cliente; null = ninguna. Máx. 80 caracteres. */
  welcome: string | null;
}

// ---------- Paquetes ----------

/** Paquete que el coach vende. Se cobra UNA sola vez al comprarlo o renovarlo. */
export interface PackageOffer {
  id: string;
  trainerId: string;
  sessions: number;
  /** Sesiones por semana; null = "a tu ritmo". */
  perWeek: number | null;
  /** Semanas de vigencia desde la compra. */
  weeks: number;
  priceCRC: Colones;
}

/** Precio de la "Sesión extra" (suma 1 sesión al paquete actual, cobro aparte). */
export const EXTRA_SESSION_PRICE_DEFAULT: Colones = 12_000;

export type Goal = "Bajar grasa" | "Ganar músculo" | "Tonificar";
export const GOALS: Goal[] = ["Bajar grasa", "Ganar músculo", "Tonificar"];

/**
 * Paquete comprado por un cliente. Un cliente tiene a lo sumo uno "activo" (el último).
 * Las sesiones usadas se calculan con las asistencias: usadas = asistidas + faltas que descuentan.
 */
export interface ClientPackage {
  id: string;
  trainerId: string;
  clientId: string;
  /** Copia de la oferta al comprar (si el coach cambia precios, esto no cambia). */
  sessions: number;
  perWeek: number | null;
  priceCRC: Colones;
  /** Sesiones extra sumadas a este paquete. */
  extraSessions: number;
  startDate: ISODate;
  /** Último día válido. */
  expiresOn: ISODate;
  /** Pago que lo activó. */
  paymentId: string;
  /** pendiente_sinpe: el cliente reportó SINPE y falta que el coach confirme. */
  state: "pagado" | "pendiente_sinpe";
}

// ---------- Clientes ----------

export type PaymentMethod = "card" | "sinpe";

export interface Client {
  id: string;
  trainerId: string;
  name: string;
  /** WhatsApp en formato E.164, p. ej. "+50688887777". */
  whatsapp: string;
  /** Token no adivinable para la vista del cliente (/c/?token=). */
  accessToken: string;
  goal: Goal;
  preferredMethod: PaymentMethod;
  /** Últimos 4 de la tarjeta guardada en la pasarela (nunca el número). null si no tiene. */
  cardLast4: string | null;
  /** SINPE Móvil del cliente, "8888-0000" (para identificar sus pagos). */
  sinpePhone: string;
  /** Recordatorios de pago (ajuste del cliente). */
  paymentReminders: boolean;
  /** Ajuste propio "Descontar sesión si no asiste"; null = usa el del coach. */
  deductOnNoShow: boolean | null;
  createdAt: ISODateTime;
}

/**
 * al_dia: paquete pagado con sesiones disponibles y que no vence pronto.
 * pendiente: vence en 0..DUE_SOON_DAYS días, le queda ≤ 1 sesión, o tiene un SINPE por confirmar.
 * vencido: sin paquete, o el paquete venció o se terminó sin renovar.
 */
export type ClientStatus = "al_dia" | "pendiente" | "vencido";
export const DUE_SOON_DAYS = 2;

export interface PackageProgress {
  /** Sesiones del paquete (incluye extras). */
  total: number;
  /** Sesiones asistidas en este paquete. */
  attended: number;
  /** Sesiones descontadas (asistidas + faltas que descuentan). */
  used: number;
  /** total − used (nunca negativo). */
  remaining: number;
  /** Sesiones agendadas a futuro, sin marcar. */
  booked: number;
  /** remaining − booked: cuántas le faltan agendar (nunca negativo). */
  toBook: number;
  /** La racha = sesiones asistidas en el paquete actual (no se reinicia por días sin entrenar). */
  streak: number;
}

export interface ClientSummary {
  client: Client;
  /** Paquete actual (el último comprado), o null. */
  pkg: ClientPackage | null;
  progress: PackageProgress | null;
  status: ClientStatus;
  /** Texto corto del estado para la fila: "Al día", "SINPE por confirmar", "Vence mañana", "Vencido hace 2 días", "Sin paquete". */
  statusDetail: string;
  /** Monto a cobrar si está pendiente o vencido (precio del paquete a renovar). */
  amountDueCRC: Colones;
}

// ---------- Pagos ----------

export type PaymentStatus = "pending_confirmation" | "paid" | "failed";
export type PaymentKind = "paquete" | "sesion_extra";

export interface Payment {
  id: string;
  trainerId: string;
  clientId: string;
  kind: PaymentKind;
  amountCRC: Colones;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Referencia SINPE o ID de cargo de la pasarela. */
  reference: string;
  /**
   * v9: comprobante del SINPE que subió el cliente, como data URL (image/png, image/jpeg o
   * image/webp), reducido en el navegador a ≤ 1280 px de lado y ≤ 300 KB. null si no subió.
   * Opcional para datos viejos.
   */
  receiptDataUrl?: string | null;
  /** Desglose simulado del cargo con tarjeta; null en SINPE. */
  fees: PaymentFees | null;
  createdAt: ISODateTime;
  confirmedAt: ISODateTime | null;
}

export interface PaymentFees {
  gatewayFeeCRC: Colones;
  platformFeeCRC: Colones;
  netToTrainerCRC: Colones;
}

// ---------- Sesiones, agenda y asistencia ----------

export type Attendance = "sin_marcar" | "asistio" | "no_asistio";

/** Una sesión agendada (por el cliente o en la semilla). */
export interface Session {
  id: string;
  trainerId: string;
  clientId: string;
  /** Paquete contra el que cuenta. */
  packageId: string;
  date: ISODate;
  start: HHMM;
  durationMin: number;
  /** Rutina de ese día, si hay. */
  routineId: string | null;
  /** "Pecho y espalda" (texto que se ve en la agenda). */
  focus: string;
  attendance: Attendance;
  /** Si la falta descontó sesión (se fija al marcar "No asistió"). */
  deducted: boolean;
}

/**
 * Momento de una sesión respecto al reloj del dispositivo:
 * past = ya terminó; now = en curso; next = la próxima por empezar; later = después.
 */
export type SessionTiming = "past" | "now" | "next" | "later";

/** Fila de la agenda (coach: de hoy; cliente: sus sesiones). */
export interface AgendaEntry {
  session: Session;
  clientName: string;
  routineName: string | null;
  end: HHMM;
  timing: SessionTiming;
  /** true si la sesión ya empezó y no está marcada: mostrar "Asistió" / "No asistió". */
  needsAttendance: boolean;
  /** v10: true si la agendó sola el horario fijo del cliente (se muestra "Fijo"). */
  recurring?: boolean;
}

/** Espacio libre del coach para agendar. */
export interface FreeSlot {
  date: ISODate;
  start: HHMM;
  durationMin: number;
  /** v10: true si es el horario fijo reservado para ESTE cliente (se muestra destacado). */
  reservedForYou?: boolean;
}

// ---------- Mensajes del coach ----------

export type MessageKind = "felicitacion" | "recordatorio";

/** Mensaje del banco. {nombre} se reemplaza por el primer nombre del cliente. */
export interface MessageTemplate {
  id: string;
  /** null = del banco de Flexivo; trainerId = propio del coach (función PRO). */
  trainerId: string | null;
  kind: MessageKind;
  text: string;
}

/** Sugerencia de mensaje en el Panel ("Mensajes para tus clientes"). */
export interface MessageSuggestion {
  /** Estable mientras la sugerencia exista: `${clientId}:${reason}`. */
  id: string;
  clientId: string;
  clientName: string;
  kind: MessageKind;
  /** "Completó 5 de 8 sesiones", "Faltó a su sesión de ayer". */
  reason: string;
  /** Plantilla propuesta (con {nombre} ya reemplazado en `text`). */
  templateId: string;
  text: string;
  /** Si ya se envió, el mensaje enviado (la tarjeta muestra "Enviado"). */
  sent: SentMessage | null;
}

/** Mensaje "enviado" al cliente. Simulado: no sale del navegador; el cliente lo ve en su Inicio. */
export interface SentMessage {
  id: string;
  trainerId: string;
  clientId: string;
  kind: MessageKind;
  text: string;
  /** id de la sugerencia que lo originó, si vino de una. */
  suggestionId: string | null;
  sentAt: ISODateTime;
  /** El cliente tocó el corazón. */
  liked: boolean;
}

// ---------- Notificaciones del coach ----------

export type CoachNotification =
  | {
      kind: "asistencia";
      id: string;
      at: ISODateTime;
      session: Session;
      clientName: string;
    }
  | {
      kind: "pago_recibido";
      id: string;
      at: ISODateTime;
      payment: Payment;
      clientName: string;
      /** "SINPE Móvil · paquete de 8 sesiones" */
      detail: string;
    }
  | {
      kind: "deuda";
      id: string;
      at: ISODateTime;
      clientId: string;
      clientName: string;
      amountCRC: Colones;
      /** "Venció hace 2 días. Ya recibió los avisos de cobro." */
      detail: string;
      /** Mensaje de WhatsApp simulado que "se envió", o null si el aviso por WhatsApp está apagado. */
      whatsappText: string | null;
    }
  | {
      /** v10: faltó 2 o más veces seguidas a su horario fijo; el coach decide si se lo quita. */
      kind: "horario_fijo";
      id: string;
      at: ISODateTime;
      clientId: string;
      clientName: string;
      misses: number;
      /** "Mariana faltó 2 veces seguidas a su horario fijo (Vie 9:00 a. m.). ¿Le quitás…?" */
      detail: string;
    }
  | {
      kind: "por_terminar";
      id: string;
      at: ISODateTime;
      clientId: string;
      clientName: string;
      /** "Le queda 1 de 8 sesiones. Avisale para que renueve." */
      detail: string;
    };

// ---------- Panel ----------

export interface DashboardSummary {
  /** YYYY-MM del mes actual. */
  month: string;
  collectedCRC: Colones;
  previousCRC: Colones;
  /** % contra el mes anterior, redondeado; null si el anterior fue 0. */
  changePct: number | null;
  agenda: AgendaEntry[];
  suggestions: MessageSuggestion[];
  /** Pagos SINPE por confirmar. */
  awaitingSinpe: { payment: Payment; clientName: string }[];
  /** Clientes pendientes por vencer o vencidos (no incluye los de SINPE por confirmar). */
  pending: ClientSummary[];
  /** Hay notificaciones (punto en la campana). */
  hasNotifications: boolean;
}

// ---------- Rutinas ----------

export type ExerciseCategory = "fuerza" | "estiramiento" | "cardio" | "pliometria";
export type ExerciseLevel = "principiante" | "intermedio";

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

/**
 * Ejercicio de la biblioteca. Textos derivados de free-exercise-db (Unlicense), en español,
 * SIN imágenes. Los que crea el coach tienen id "custom_…" y source "coach".
 */
export interface LibraryExercise {
  id: string;
  nameEs: string;
  nameEn: string;
  category: ExerciseCategory;
  /** "Peso corporal", "Mancuernas", "Barra", "Polea", "Máquina", "Kettlebell", "Bandas", … */
  equipment: string;
  level: ExerciseLevel;
  muscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  /** Pasos de "Cómo hacerlo". */
  instructions: string[];
  /** Video (precargado o del coach), o null. */
  video: ExerciseVideo | null;
  /** "biblioteca" = de la biblioteca base; "coach" = creado por el coach. */
  source?: "biblioteca" | "coach";
}

/** Video de YouTube. Solo con el reproductor oficial (youtube-nocookie.com/embed). Nunca se descarga. */
export interface ExerciseVideo {
  /** 11 caracteres [A-Za-z0-9_-]. */
  youtubeId: string;
  title: string | null;
  channel: string;
  source: "precargado" | "coach";
}

/**
 * v8: tipo de ejecución al prescribir un ejercicio. superserie/biserie/triserie/circuito agrupan
 * ejercicios CONSECUTIVOS con el mismo tipo y el mismo `group` (A, B, C…): se hacen seguidos sin
 * descanso entre ellos, y el descanso va al final del grupo.
 */
export const TECHNIQUES = {
  serie: { label: "Series", detail: "Series normales con descanso entre cada una" },
  superserie: { label: "Superserie", detail: "Dos ejercicios de músculos opuestos, seguidos sin descanso" },
  biserie: { label: "Biserie", detail: "Dos ejercicios del mismo músculo, seguidos sin descanso" },
  triserie: { label: "Triserie", detail: "Tres ejercicios seguidos sin descanso" },
  dropset: { label: "Dropset", detail: "Al fallo, bajás el peso y seguís sin descansar" },
  piramide: { label: "Pirámide", detail: "Subís el peso y bajás las repeticiones en cada serie" },
  circuito: { label: "Circuito", detail: "Varios ejercicios en ronda, descanso al final de cada vuelta" },
} as const;
export type Technique = keyof typeof TECHNIQUES;

export interface RoutineExerciseInput {
  exerciseId: string;
  /** v8. Si falta en datos viejos, "serie". */
  technique?: Technique;
  /** v8. Letra del grupo para superserie/biserie/triserie/circuito ("A", "B"…); null en los demás. */
  group?: string | null;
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

/** Ejercicio de una rutina, ya resuelto para mostrar. */
export interface RoutineExercise extends RoutineExerciseInput {
  name: string;
  muscle: MuscleGroup | null;
  equipment: string | null;
  instructions: string[];
  video: ExerciseVideo | null;
}

/** Rutina asignada a un cliente. */
export interface Routine {
  id: string;
  trainerId: string;
  clientId: string;
  name: string;
  weekdays: Weekday[];
  exercises: RoutineExercise[];
  /** id de la favorita de la que salió, si salió de una. */
  fromFavoriteId: string | null;
}

/** Rutina favorita del coach (plantilla reutilizable, sin cliente). */
export interface FavoriteRoutine {
  id: string;
  trainerId: string;
  name: string;
  weekdays: Weekday[];
  exercises: RoutineExerciseInput[];
  /** Duración estimada en minutos, o null. */
  durationMin: number | null;
}


export interface NewExerciseInput {
  nameEs: string;
  muscle: MuscleGroup;
  equipment: string;
  instructions: string[];
  /** Link de YouTube opcional. */
  youtubeUrl: string | null;
}

// ---------- Medidas ----------

/** v7: solo peso, % de grasa y masa muscular en kilos. */
export type MeasureKey = "peso" | "grasa" | "musculo";

export interface MeasureSeries {
  key: MeasureKey;
  /** "Peso", "% de grasa", "Masa muscular" */
  label: string;
  /** "kg" o "%". */
  unit: string;
  /** Un punto por mes, del más viejo al más nuevo. */
  points: { month: string; value: number }[];
}

export interface Measurement {
  id: string;
  clientId: string;
  date: ISODate;
  values: Record<MeasureKey, number>;
}

// ---------- v7: agenda completa, ánimo de la mascota, pesos y descanso ----------

/** Ánimo de la mascota de la meta, con un mensaje de motivación (en voseo, del coach o de la app). */
export interface Mood {
  /**
   * feliz: asistió a su última sesión. triste: faltó a su última sesión.
   * celebrando: completó el paquete o llegó a un hito (mitad, múltiplo de 3).
   * tranquilo: todavía no tiene sesiones marcadas en este paquete o lleva días sin entrenar.
   */
  kind: "feliz" | "triste" | "celebrando" | "tranquilo";
  message: string;
}

/** Peso registrado por el cliente para un ejercicio (PRO). */
export interface WeightLog {
  id: string;
  clientId: string;
  exerciseId: string;
  date: ISODate;
  /** Kilos, hasta 1 decimal, 0.5–500. */
  kg: number;
  /** Repeticiones hechas con ese peso, opcional. */
  reps: number | null;
  /** v8: series hechas, opcional (1–20). */
  sets: number | null;
}

export interface NewPackageOfferInput {
  sessions: number;
  perWeek: number | null;
  weeks: number;
  priceCRC: Colones;
}

// ---------- v8: solo PRO con 3 meses gratis, membresía, cobros por mes, progreso ----------

/** v8: ya no hay Free. El coach empieza con 3 meses de prueba gratis. */
export const TRIAL_MONTHS = 3;
/** Precio mensual de la membresía, en dólares (los cobros a clientes siguen en colones). */
export const MEMBERSHIP_PRICE_USD = 19.99;

export interface Membership {
  /** prueba: dentro de los 3 meses gratis. activa: pagó. vencida: terminó la prueba o se canceló sin pagar. */
  status: "prueba" | "activa" | "vencida";
  trialStartedOn: ISODate;
  trialEndsOn: ISODate;
  /** Días de prueba que quedan (0 si no está en prueba). */
  trialDaysLeft: number;
  priceUSD: number;
  /** Tarjeta guardada para la membresía (últimos 4), o null. */
  cardLast4: string | null;
  /** Próximo cobro (si activa) o primer cobro al terminar la prueba (si dejó tarjeta). null si no hay. */
  nextChargeOn: ISODate | null;
  /** Si el coach pidió no renovar. */
  cancelAtPeriodEnd: boolean;
  /** Cobros de la membresía, simulados, más nuevo primero. */
  history: { date: ISODate; amountUSD: number; status: "pagado" }[];
}

/** Resumen de cobros de un mes (panel de cobros). */
export interface MonthCollections {
  /** YYYY-MM */
  month: string;
  totalCRC: Colones;
  paymentsCount: number;
  /** Desglose por método. */
  byMethod: { card: Colones; sinpe: Colones };
  /** Desglose por tipo. */
  byKind: { paquete: Colones; sesion_extra: Colones };
}

/** Lo que el cliente puede reagendar este mes. */
export interface RescheduleAllowance {
  used: number;
  limit: number;
  remaining: number;
  /** Primer día del mes siguiente (cuando se renueva el cupo). */
  resetsOn: ISODate;
  /** v11: horas antes del inicio en que se cierra el reagendado (0 = hasta que empiece). */
  cutoffHours: number;
}

/** Progreso de un cliente en un ejercicio (lo que registró), para gráficos del coach. */
export interface ExerciseProgress {
  exerciseId: string;
  name: string;
  muscle: MuscleGroup | null;
  /** Del más viejo al más nuevo. */
  logs: WeightLog[];
  /** Mejor peso y su fecha, o null. */
  best: { kg: number; date: ISODate } | null;
}

// ---------- v9: días bloqueados ----------

/** Día bloqueado por el coach (feriado, vacaciones…). No se ofrecen espacios ese día. */
export interface BlockedDay {
  id: string;
  trainerId: string;
  date: ISODate;
  /** "Feriado", "Vacaciones"… 0–40 caracteres; null = sin motivo. */
  reason: string | null;
}

// ---------- v10: horarios fijos ----------

/**
 * Horario fijo que el coach reserva para un cliente que entrena siempre el mismo día y hora.
 * Ese espacio no se ofrece a otros clientes al agendar o reagendar.
 */
export interface RecurringSlot {
  id: string;
  trainerId: string;
  clientId: string;
  weekday: Weekday;
  /** Debe ser uno de los freeSlotTimes del coach. */
  start: HHMM;
}

// ---------- v11: tiempo límite para reagendar ----------

/** Opciones del límite para reagendar, en horas (0 = sin límite, hasta que empiece). */
export const RESCHEDULE_CUTOFF_OPTIONS = [0, 2, 4, 6, 12, 24, 48] as const;
export const RESCHEDULE_CUTOFF_DEFAULT = 12;
