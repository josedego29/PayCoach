// Datos de ejemplo de Flexivo (v11), relativos a la fecha del dispositivo al cargar o reiniciar.
// Los estados de los clientes NO se fijan a mano: salen de las reglas (paquete, vencimiento,
// sesiones asistidas, SINPE por confirmar). Lo único que se fabrica son los hechos.

import {
  addDays,
  addMonths,
  computeFees,
  crDate,
  crInstant,
  diffDays,
  expiryFor,
  weekdayOf,
  overlaps,
} from "@/lib/domain/logic";
import type {
  Client,
  ClientPackage,
  FavoriteRoutine,
  Goal,
  ISODate,
  Measurement,
  MeasureKey,
  PackageOffer,
  Payment,
  PaymentMethod,
  RoutineExerciseInput,
  SentMessage,
  Session,
  Technique,
  Trainer,
  TrainerSettings,
  HHMM,
  WeightLog,
  RecurringSlot,
  Weekday,
} from "@/lib/domain/types";
import { EXTRA_SESSION_PRICE_DEFAULT, RESCHEDULE_CUTOFF_DEFAULT, TRIAL_MONTHS } from "@/lib/domain/types";
import { newId, type RecurringSkip, type StoreState, type StoredRoutine, type StoredSession } from "@/lib/store/state";

export const DEMO_TRAINER_ID = "trainer_andres";
export const DEMO_CLIENT_KEY = "valeria";

const FREE_SLOT_TIMES: HHMM[] = ["06:00", "07:30", "09:00", "10:30", "16:00", "17:30"];

const ex = (
  exerciseId: string,
  sets: number,
  reps: string,
  restSec: number | null,
  note: string | null = null,
  technique: Technique = "serie",
  group: string | null = null,
): RoutineExerciseInput => ({
  exerciseId,
  sets,
  reps,
  restSec,
  note,
  technique,
  group,
});

interface ClientSeed {
  key: string;
  name: string;
  goal: Goal;
  method: PaymentMethod;
  cardLast4: string | null;
  sessions: number;
  perWeek: number | null;
  weeks: number;
  priceCRC: number;
  attended: number;
  /** Días atrás en que empezó el paquete actual (Valeria sale de sus sesiones). */
  startAgo: number;
  /** Último día (días atrás) en que pudo asistir en el pasado. */
  lastAttendedAgo: number;
  joinedAgo: number;
  /** Separación en días entre compras anteriores (de la más reciente hacia atrás). */
  gaps: number[];
  baseTime: HHMM;
  durationMin: number;
}

const CLIENTS: ClientSeed[] = [
  { key: "valeria", name: "Valeria Mora", goal: "Bajar grasa", method: "card", cardLast4: "4417", sessions: 8, perWeek: 2, weeks: 4, priceCRC: 45_000, attended: 5, startAgo: 0, lastAttendedAgo: 1, joinedAgo: 150, gaps: [28, 30, 28, 29, 28], baseTime: "06:00", durationMin: 60 },
  { key: "daniel", name: "Daniel Quesada", goal: "Ganar músculo", method: "card", cardLast4: "1128", sessions: 12, perWeek: 3, weeks: 4, priceCRC: 60_000, attended: 7, startAgo: 17, lastAttendedAgo: 2, joinedAgo: 200, gaps: [28, 28, 31, 28, 30], baseTime: "07:30", durationMin: 60 },
  { key: "mariana", name: "Mariana Solís", goal: "Tonificar", method: "sinpe", cardLast4: null, sessions: 8, perWeek: 2, weeks: 4, priceCRC: 45_000, attended: 2, startAgo: 9, lastAttendedAgo: 3, joinedAgo: 90, gaps: [35, 28, 30], baseTime: "09:00", durationMin: 45 },
  { key: "lucia", name: "Lucía Campos", goal: "Tonificar", method: "sinpe", cardLast4: null, sessions: 8, perWeek: 2, weeks: 4, priceCRC: 45_000, attended: 8, startAgo: 19, lastAttendedAgo: 1, joinedAgo: 120, gaps: [35, 31, 28], baseTime: "10:30", durationMin: 60 },
  { key: "josepablo", name: "José Pablo Vargas", goal: "Ganar músculo", method: "sinpe", cardLast4: null, sessions: 12, perWeek: 3, weeks: 4, priceCRC: 60_000, attended: 12, startAgo: 20, lastAttendedAgo: 1, joinedAgo: 70, gaps: [35, 30], baseTime: "16:00", durationMin: 60 },
  { key: "esteban", name: "Esteban Rojas", goal: "Ganar músculo", method: "card", cardLast4: "9033", sessions: 8, perWeek: 2, weeks: 4, priceCRC: 60_000, attended: 8, startAgo: 29, lastAttendedAgo: 3, joinedAgo: 160, gaps: [28, 28, 32, 28], baseTime: "17:30", durationMin: 60 },
  { key: "carolina", name: "Carolina Araya", goal: "Bajar grasa", method: "sinpe", cardLast4: null, sessions: 8, perWeek: 2, weeks: 4, priceCRC: 35_000, attended: 7, startAgo: 26, lastAttendedAgo: 2, joinedAgo: 80, gaps: [28, 33], baseTime: "07:30", durationMin: 60 },
  { key: "andrea", name: "Andrea Jiménez", goal: "Bajar grasa", method: "sinpe", cardLast4: null, sessions: 10, perWeek: null, weeks: 8, priceCRC: 55_000, attended: 4, startAgo: 6, lastAttendedAgo: 2, joinedAgo: 6, gaps: [], baseTime: "10:30", durationMin: 60 },
];

/** Horas de respaldo para el historial si los seis espacios de un día ya están ocupados. */
const EXTRA_TIMES: HHMM[] = ["12:00", "18:30", "14:00", "19:30"];

const FOCUS_ROTATION = ["Pecho y espalda", "Piernas y glúteos", "Hombros y brazos", "Cuerpo completo", "Espalda y bíceps", "Pecho y tríceps"];

/** Medidas de Valeria jul→dic: peso (kg), % de grasa y masa muscular (kg); 6 meses que terminan en el actual. */
const VALERIA_MEASURES: Record<MeasureKey, number[]> = {
  peso: [78.9, 77.8, 76.2, 75.1, 73.6, 72.4],
  grasa: [31.5, 30.7, 29.8, 29, 28.1, 27.2],
  musculo: [28.1, 28.3, 28.6, 28.8, 29.1, 29.4],
};

/** Registros de peso de Valeria, del más viejo al más nuevo. */
const VALERIA_WEIGHTS: { exerciseId: string; sets: number; reps: number; kg: number[] }[] = [
  { exerciseId: "Barbell_Bench_Press_-_Medium_Grip", sets: 4, reps: 8, kg: [22.5, 25, 25, 27.5, 27.5] },
  { exerciseId: "Wide-Grip_Lat_Pulldown", sets: 3, reps: 10, kg: [27.5, 30, 30, 32.5, 32.5] },
  { exerciseId: "Barbell_Squat", sets: 4, reps: 10, kg: [30, 32.5, 35, 35, 37.5] },
];

/**
 * Comprobante DE MUESTRA para la semilla (nunca uno real). SVG solo para datos internos: lo que
 * sube el cliente se valida como PNG, JPG o WebP. Solo ASCII (entidades) para que btoa funcione.
 */
function exampleReceipt(amountCRC: number, date: ISODate, trainer: Trainer): string {
  const amount = `&#8353;${String(amountCRC).replace(/\B(?=(\d{3})+$)/g, ".")}`;
  const day = date.split("-").reverse().join("/");
  const line = (y: number, size: number, text: string, color = "#111") =>
    `<text x="180" y="${y}" font-size="${size}" fill="${color}">${text}</text>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640" font-family="sans-serif" text-anchor="middle">` +
    `<rect width="360" height="640" fill="#fff"/>` +
    line(80, 22, "Comprobante de ejemplo") +
    line(130, 18, "SINPE M&#243;vil", "#555") +
    line(250, 44, amount) +
    line(330, 18, `${trainer.sinpePhone} &#8594; ${trainer.name.split(" ")[0]}`) +
    line(375, 16, day, "#555") +
    line(580, 14, "Datos de ejemplo", "#888") +
    `</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg.replace(/[\u0080-\uffff]/g, (c) => `&#${c.charCodeAt(0)};`))}`;
}

export function buildSeed(now: Date): StoreState {
  const today = crDate(now);
  /** El próximo 1 de enero (posterior a hoy): feriado bloqueado; no se le agendan sesiones. */
  const holiday: ISODate = `${Number(today.slice(0, 4)) + 1}-01-01`;
  const iso = (date: ISODate, time: HHMM): string => crInstant(date, time).toISOString();

  const trainer: Trainer = {
    id: DEMO_TRAINER_ID,
    name: "Andrés Mora",
    title: "Entrenador personal",
    sinpePhone: "8888-0000",
    merchantAccountId: "acct_mock_andres",
  };
  const settings: TrainerSettings = {
    trainerId: trainer.id,
    askAttendanceAfterMin: 10,
    deductOnNoShow: true,
    whatsappOnOverdue: true,
    proTrial: true,
    branding: { logoDataUrl: null, businessName: null, accent: "turquesa", welcome: null },
    clientReschedulesPerMonth: 2,
    rescheduleCutoffHours: RESCHEDULE_CUTOFF_DEFAULT,
    hiddenTemplateIds: [],
    freeSlotTimes: [...FREE_SLOT_TIMES],
    workDays: [1, 2, 3, 4, 5, 6],
    sessionMinutes: 60,
  };
  const offers: PackageOffer[] = [
    { id: "offer_8", trainerId: trainer.id, sessions: 8, perWeek: 2, weeks: 4, priceCRC: 45_000 },
    { id: "offer_12", trainerId: trainer.id, sessions: 12, perWeek: 3, weeks: 4, priceCRC: 60_000 },
    { id: "offer_10", trainerId: trainer.id, sessions: 10, perWeek: null, weeks: 8, priceCRC: 55_000 },
  ];

  // ---------- Favoritas y rutinas ----------
  const favorites: FavoriteRoutine[] = [
    {
      id: "fav_superior_a",
      trainerId: trainer.id,
      name: "Tren superior A",
      weekdays: [1],
      durationMin: 45,
      exercises: [
        ex("Barbell_Bench_Press_-_Medium_Grip", 4, "8", 90, "Bajá la barra controlado, sin rebotar."),
        ex("Wide-Grip_Lat_Pulldown", 3, "10", 75, "Apretá los omóplatos al final.", "superserie", "A"),
        ex("Dumbbell_Shoulder_Press", 3, "12", 60, "Sin impulso con las piernas.", "superserie", "A"),
      ],
    },
    {
      id: "fav_inferior",
      trainerId: trainer.id,
      name: "Tren inferior",
      weekdays: [4],
      durationMin: 50,
      exercises: [
        ex("Barbell_Squat", 4, "10", 90, "Bajá controlado, espalda recta."),
        ex("Dumbbell_Lunges", 3, "12", 60),
        ex("Butt_Lift_Bridge", 3, "15", 45, "Pausa de 1 s arriba."),
        ex("Hip_Extension_with_Bands", 3, "15", 45),
        ex("Calf_Press", 3, "15", 45, null, "dropset"),
      ],
    },
    {
      id: "fav_cuerpo",
      trainerId: trainer.id,
      name: "Cuerpo completo",
      weekdays: [],
      durationMin: 45,
      exercises: [
        ex("Goblet_Squat", 3, "12", 60),
        ex("Pushups", 3, "10", 60),
        ex("One-Arm_Dumbbell_Row", 3, "10", 60),
        ex("Dumbbell_Lunges", 2, "10", 45),
        ex("Dead_Bug", 3, "12", 30),
        ex("Plank", 3, "40 s", 30),
      ],
    },
    {
      id: "fav_gluteos",
      trainerId: trainer.id,
      name: "Glúteos y core",
      weekdays: [],
      durationMin: 40,
      exercises: [
        ex("Glute_Kickback", 3, "15", 45),
        ex("Butt_Lift_Bridge", 4, "15", 45),
        ex("Monster_Walk", 3, "12", 45),
        ex("Dead_Bug", 3, "12", 30),
        ex("Plank", 3, "45 s", 30),
      ],
    },
  ];
  const favoriteByName = (name: string) => favorites.find((f) => f.name === name)!;
  const routines: StoredRoutine[] = [];
  const routineIdByClientDay = new Map<string, string>();
  const addRoutine = (clientId: string, fav: FavoriteRoutine): StoredRoutine => {
    const r: StoredRoutine = {
      id: newId("rut"),
      trainerId: trainer.id,
      clientId,
      name: fav.name,
      weekdays: [...fav.weekdays],
      exercises: fav.exercises.map((e) => ({ ...e })),
      fromFavoriteId: fav.id,
    };
    routines.push(r);
    for (const d of r.weekdays) routineIdByClientDay.set(`${clientId}:${d}`, r.id);
    return r;
  };

  // ---------- Clientes ----------
  const clients: Client[] = CLIENTS.map((c, i) => ({
    id: `client_${c.key}`,
    trainerId: trainer.id,
    name: c.name,
    whatsapp: `+5068888${String(1001 + i)}`,
    accessToken: globalThis.crypto.randomUUID(),
    goal: c.goal,
    preferredMethod: c.method,
    cardLast4: c.cardLast4,
    sinpePhone: `8888-${String(1001 + i)}`,
    paymentReminders: true,
    deductOnNoShow: c.key === "mariana" ? false : null,
    createdAt: iso(addDays(today, -c.joinedAgo), "09:00"),
  }));
  const clientOfKey = (key: string) => clients.find((c) => c.id === `client_${key}`)!;

  // ---------- Sesiones (con control de espacios ocupados) ----------
  const sessions: StoredSession[] = [];
  const mark = (date: ISODate, start: HHMM, durationMin: number) => sessions.some((s) => s.date === date && overlaps(s, { start, durationMin }));
  const pickTime = (date: ISODate, preferred: HHMM, durationMin: number): HHMM => {
    for (const t of [preferred, ...FREE_SLOT_TIMES, ...EXTRA_TIMES]) if (!mark(date, t, durationMin)) return t;
    return preferred;
  };
  const addSession = (
    clientKey: string,
    packageId: string,
    date: ISODate,
    preferred: HHMM,
    durationMin: number,
    attendance: Session["attendance"],
    focus: string,
    routineId: string | null,
    exactTime = false,
  ) => {
    const client = clientOfKey(clientKey);
    sessions.push({
      id: newId("ses"),
      trainerId: trainer.id,
      clientId: client.id,
      packageId,
      date,
      start: exactTime ? preferred : pickTime(date, preferred, durationMin),
      durationMin,
      routineId,
      focus,
      attendance,
      deducted: false,
    });
  };

  /** `count` fechas repartidas entre from y to (inclusive), sin domingos ni repetidas. */
  const spread = (count: number, from: ISODate, to: ISODate): ISODate[] => {
    const span = diffDays(to, from);
    const used = new Set<ISODate>();
    const out: ISODate[] = [];
    for (let i = 0; i < count; i++) {
      const target = addDays(from, count === 1 ? span : Math.round((i * span) / (count - 1)));
      let chosen: ISODate | null = null;
      for (let delta = 0; delta <= span + 1 && !chosen; delta++) {
        for (const sign of delta === 0 ? [1] : [1, -1]) {
          const d = addDays(target, delta * sign);
          if (d < from || d > to || used.has(d) || weekdayOf(d) === 0) continue;
          chosen = d;
          break;
        }
      }
      const d = chosen ?? target;
      used.add(d);
      out.push(d);
    }
    return out.sort();
  };
  const nextWorkday = (date: ISODate): ISODate => (weekdayOf(date) === 0 ? addDays(date, 1) : date);

  const packages: ClientPackage[] = [];
  const payments: Payment[] = [];
  let ref = 0;
  const addPayment = (clientKey: string, date: ISODate, amount: number, status: Payment["status"], createdAt?: string): Payment => {
    const client = clientOfKey(clientKey);
    ref++;
    const confirmed = status === "paid";
    const at = createdAt ?? iso(date, "12:00");
    const payment: Payment = {
      id: newId("pay"),
      trainerId: trainer.id,
      clientId: client.id,
      kind: "paquete",
      amountCRC: amount,
      method: client.preferredMethod,
      status,
      reference: client.preferredMethod === "card" ? `ch_mock_seed_${ref}` : `SINPE${60_000_000 + ref * 137}`,
      receiptDataUrl: null,
      fees: client.preferredMethod === "card" && confirmed ? computeFees(amount) : null,
      createdAt: at,
      confirmedAt: confirmed ? at : null,
    };
    payments.push(payment);
    return payment;
  };

  const FOCUS = (i: number) => FOCUS_ROTATION[i % FOCUS_ROTATION.length];

  // Rutinas (antes de las sesiones de hoy para poder enlazarlas): Valeria primero.
  const valeria = clientOfKey("valeria");
  addRoutine(valeria.id, favoriteByName("Tren inferior"));
  addRoutine(valeria.id, favoriteByName("Tren superior A"));
  routines.reverse(); // las asignadas más nuevas primero: Tren superior A, luego Tren inferior
  const others: [string, string][] = [
    ["daniel", "Tren superior A"],
    ["mariana", "Cuerpo completo"],
    ["lucia", "Glúteos y core"],
    ["josepablo", "Tren superior A"],
    ["esteban", "Tren inferior"],
    ["carolina", "Glúteos y core"],
    ["andrea", "Cuerpo completo"],
  ];
  for (const [key, fav] of others) addRoutine(clientOfKey(key).id, favoriteByName(fav));

  // Si el día no es de ninguna rutina, las sesiones de Valeria usan Tren superior A.
  const valeriaFallbackId = routines.find((r) => r.clientId === valeria.id && r.name === "Tren superior A")!.id;
  const valeriaRoutineId = (wd: number) => routineIdByClientDay.get(`${valeria.id}:${wd}`) ?? valeriaFallbackId;

  // Agenda de hoy (sin marcar): 6:00, 7:30, 9:00 y 17:30.
  const todayWd = weekdayOf(today);
  addSession("valeria", "pkg_valeria", today, "06:00", 60, "sin_marcar", "Pecho y espalda", valeriaRoutineId(todayWd), true);
  addSession("daniel", "pkg_daniel", today, "07:30", 60, "sin_marcar", "Pecho y tríceps", null, true);
  addSession("mariana", "pkg_mariana", today, "09:00", 45, "sin_marcar", "Cuerpo completo", null, true);
  addSession("esteban", "pkg_esteban", today, "17:30", 60, "sin_marcar", "Espalda y bíceps", null, true);

  // Mariana faltó ayer (o el sábado, si ayer fue domingo) y también la semana anterior, a su
  // horario fijo de las 9:00: la demo abre con la sugerencia de quitárselo. No se descuenta.
  let marianaMissed = addDays(today, -1);
  if (weekdayOf(marianaMissed) === 0) marianaMissed = addDays(marianaMissed, -1);
  for (const date of [addDays(marianaMissed, -7), marianaMissed]) {
    addSession("mariana", "pkg_mariana", date, "09:00", 45, "no_asistio", "Cuerpo completo", null, true);
  }

  // Próximas sesiones agendadas.
  let nextValeria = addDays(today, 1);
  while (nextValeria === holiday || (weekdayOf(nextValeria) !== 1 && weekdayOf(nextValeria) !== 4)) nextValeria = addDays(nextValeria, 1);
  addSession("valeria", "pkg_valeria", nextValeria, "06:00", 60, "sin_marcar", weekdayOf(nextValeria) === 1 ? "Pecho y espalda" : "Piernas y glúteos", valeriaRoutineId(weekdayOf(nextValeria)), true);

  for (const c of CLIENTS) {
    const isValeria = c.key === "valeria";
    const pkgId = `pkg_${c.key}`;

    // Fechas de sesiones asistidas (pasadas)
    let attendedDates: ISODate[];
    if (isValeria) {
      attendedDates = [];
      for (let back = 1; attendedDates.length < c.attended; back++) {
        const d = addDays(today, -back);
        if (weekdayOf(d) === 1 || weekdayOf(d) === 4) attendedDates.unshift(d);
      }
    } else {
      const to = addDays(today, -c.lastAttendedAgo);
      const from = addDays(today, -c.startAgo);
      attendedDates = spread(c.attended, from, to);
    }
    const startDate = isValeria ? attendedDates[0] : addDays(today, -c.startAgo);

    const payment = addPayment(c.key, startDate, c.priceCRC, "paid");
    packages.push({
      id: pkgId,
      trainerId: trainer.id,
      clientId: `client_${c.key}`,
      sessions: c.sessions,
      perWeek: c.perWeek,
      priceCRC: c.priceCRC,
      extraSessions: 0,
      startDate,
      expiresOn: expiryFor(startDate, c.weeks),
      paymentId: payment.id,
      state: "pagado",
    });

    // Compras anteriores (historial de pagos de meses anteriores)
    let date = startDate;
    const joined = crDate(clients.find((cl) => cl.id === `client_${c.key}`)!.createdAt);
    c.gaps.forEach((gap, i) => {
      date = addDays(date, -gap);
      if (date < joined) return;
      addPayment(c.key, date, Math.max(20_000, c.priceCRC - 2_500 * (i + 1)), "paid");
    });

    // Sesiones asistidas
    attendedDates.forEach((d, i) => {
      const wd = weekdayOf(d);
      const routineId = isValeria ? valeriaRoutineId(wd) : (routineIdByClientDay.get(`client_${c.key}:${wd}`) ?? null);
      const focus = isValeria ? (wd === 1 ? "Pecho y espalda" : "Piernas y glúteos") : FOCUS(i + c.key.length);
      addSession(c.key, pkgId, d, c.baseTime, c.durationMin, "asistio", focus, routineId, isValeria);
    });
  }

  const upcoming: [string, number[], number][] = [
    ["daniel", [2, 4], 60],
    ["mariana", [3, 5], 45],
    ["andrea", [1, 3, 5], 60],
  ];
  for (const [key, offsets, dur] of upcoming) {
    const base = CLIENTS.find((c) => c.key === key)!.baseTime;
    const taken = (d: ISODate) => sessions.some((s) => s.clientId === `client_${key}` && s.date === d);
    offsets.forEach((o, i) => {
      let date = nextWorkday(addDays(today, o));
      while (date === holiday || weekdayOf(date) === 0 || taken(date)) date = addDays(date, 1);
      addSession(key, `pkg_${key}`, date, base, dur, "sin_marcar", FOCUS(i + 2), null);
    });
  }


  // SINPE por confirmar: Lucía y José Pablo renovaron (paquete nuevo en pendiente_sinpe).
  const pendingSinpe: [string, string, number, number][] = [
    ["lucia", "SINPE48213977", 45_000, 2],
    ["josepablo", "SINPE48214410", 60_000, 5],
  ];
  for (const [key, reference, amount, hoursAgo] of pendingSinpe) {
    const c = CLIENTS.find((x) => x.key === key)!;
    const client = clientOfKey(key);
    const at = new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
    const payment = addPayment(key, today, amount, "pending_confirmation", at);
    payment.reference = reference;
    // Uno trae comprobante de ejemplo para mostrar la revisión del coach.
    if (key === "josepablo") payment.receiptDataUrl = exampleReceipt(amount, today, trainer);
    const offer = offers.find((o) => o.sessions === c.sessions)!;
    packages.push({
      id: `pkg_${key}_nuevo`,
      trainerId: trainer.id,
      clientId: client.id,
      sessions: offer.sessions,
      perWeek: offer.perWeek,
      priceCRC: offer.priceCRC,
      extraSessions: 0,
      startDate: today,
      expiresOn: expiryFor(today, offer.weeks),
      paymentId: payment.id,
      state: "pendiente_sinpe",
    });
  }

  // ---------- Mensajes enviados ----------
  const sentMessages: SentMessage[] = [
    {
      id: newId("msg"),
      trainerId: trainer.id,
      clientId: valeria.id,
      kind: "felicitacion",
      text: "¡5 seguidas, Valeria! Estoy muy orgulloso de vos, seguí así.",
      suggestionId: null,
      sentAt: iso(addDays(today, -1), "18:00"),
      liked: false,
    },
    {
      id: newId("msg"),
      trainerId: trainer.id,
      clientId: clientOfKey("daniel").id,
      kind: "felicitacion",
      text: "¡Ya pasaste la mitad del paquete, Daniel! Estoy muy orgulloso de vos, seguí así.",
      suggestionId: null,
      sentAt: iso(addDays(today, -6), "10:00"),
      liked: true,
    },
  ];

  // ---------- Medidas ----------
  const measurements: Measurement[] = [];
  // Una por mes; la última es de ayer para que una medición de hoy no la reemplace.
  const measureDate = (i: number) => (i === 5 ? addDays(today, -1) : addMonths(today, -(5 - i)));
  for (let i = 0; i < 6; i++) {
    const values = {} as Record<MeasureKey, number>;
    for (const key of Object.keys(VALERIA_MEASURES) as MeasureKey[]) values[key] = VALERIA_MEASURES[key][i];
    measurements.push({ id: newId("med"), clientId: valeria.id, date: measureDate(i), values });
  }
  clients.forEach((c, idx) => {
    if (c.id === valeria.id) return;
    const w0 = 62 + ((idx * 7) % 24);
    for (let i = 0; i < 6; i++) {
      measurements.push({
        id: newId("med"),
        clientId: c.id,
        date: measureDate(i),
        values: {
          peso: Math.round((w0 - (0.5 + (idx % 3) * 0.3) * i) * 10) / 10,
          grasa: Math.round((28 + (idx % 5) - 0.6 * i) * 10) / 10,
          musculo: Math.round((27 + (idx % 4) * 1.5 + 0.25 * i) * 10) / 10,
        },
      });
    }
  });

  // ---------- Pesos registrados (en fechas de sesiones pasadas de Valeria) ----------
  const valeriaDates = sessions
    .filter((s) => s.clientId === valeria.id && s.attendance === "asistio")
    .map((s) => s.date)
    .sort();
  const weightLogs: WeightLog[] = VALERIA_WEIGHTS.flatMap(({ exerciseId, sets, reps, kg }) => {
    const dates = valeriaDates.slice(-kg.length);
    return dates.map((date, i) => ({ id: newId("kg"), clientId: valeria.id, exerciseId, date, kg: kg[i], reps, sets }));
  });

  // ---------- Horarios fijos ----------
  // Valeria entrena lunes y jueves (sus rutinas y sesiones); Daniel, martes y jueves; Mariana, el día de sus faltas.
  const fixedTimes: [string, Weekday, HHMM][] = [
    ["valeria", 1, "06:00"],
    ["valeria", 4, "06:00"],
    ["daniel", 2, "07:30"],
    ["daniel", 4, "07:30"],
    ["mariana", weekdayOf(marianaMissed), "09:00"],
  ];
  const recurringSlots: RecurringSlot[] = fixedTimes.map(([key, weekday, start]) => ({
    id: `fix_${key}_${weekday}`,
    trainerId: trainer.id,
    clientId: `client_${key}`,
    weekday,
    start,
  }));
  const slotFor = (s: { clientId: string; date: ISODate; start: HHMM }) =>
    recurringSlots.find((r) => r.clientId === s.clientId && r.start === s.start && r.weekday === weekdayOf(s.date));
  for (const session of sessions) {
    const slot = slotFor(session);
    if (slot) session.fromRecurring = slot.id;
  }
  // Las demás fechas de Valeria dentro de su paquete quedan libres: le falta agendar 1 sesión.
  const valeriaEnd = packages.find((p) => p.id === "pkg_valeria")!.expiresOn;
  const recurringSkips: RecurringSkip[] = [];
  for (let date = addDays(today, 1); date <= valeriaEnd; date = addDays(date, 1)) {
    const slot = recurringSlots.find((r) => r.clientId === valeria.id && r.weekday === weekdayOf(date));
    if (slot && date !== nextValeria) recurringSkips.push({ slotId: slot.id, date });
  }

  sessions.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

  return {
    trainer,
    settings,
    offers,
    extraSessionPriceCRC: EXTRA_SESSION_PRICE_DEFAULT,
    clients,
    packages,
    payments,
    sessions,
    sentMessages,
    customTemplates: [],
    suggestionPicks: {},
    membership: {
      trialStartedOn: today,
      trialEndsOn: addMonths(today, TRIAL_MONTHS),
      anchor: addMonths(today, TRIAL_MONTHS),
      periods: 0,
      lapsed: false,
      cardLast4: null,
      cancelAtPeriodEnd: false,
      history: [],
    },
    reschedules: [],
    blockedDays: [{ id: newId("blk"), trainerId: trainer.id, date: holiday, reason: "Feriado" }],
    recurringSlots,
    recurringSkips,
    recurringDismissed: {},
    routines,
    favorites,
    customExercises: [],
    exerciseVideos: {},
    measurements,
    weightLogs,
    clockOffsetDays: 0,
    frozenTime: null,
    activeClientId: valeria.id,
    processedEvents: new Set(),
    cardIntents: {},
  };
}
