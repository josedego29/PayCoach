import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload, buildChargeEvent, getPaymentProvider, signEvent } from "@/lib/payments/mock-gateway";
import { InvalidSignatureError, MOCK_SIGNATURE_HEADER, type ChargeInput } from "@/lib/payments/types";
import { WebhookPayloadError } from "@/lib/payments/mock-gateway";
import { processWebhookEvent } from "@/lib/payments/webhook";
import { addDays, changePct, crDate, previousMonth } from "@/lib/domain/logic";
import {
  FREE_FAVORITES_LIMIT,
  MUSCLE_GROUPS,
  type RoutineExerciseInput,
  type RoutineInput,
} from "@/lib/domain/types";
import * as svc from "@/lib/services";
import { db, newId } from "@/lib/store/store";
import { bankTemplates } from "@/lib/messaging/bank";

const T = "trainer_andres";
const FAKE = "trainer_falso";
/** Lunes 21/12/2026, 12:00 en Costa Rica. */
const NOW = new Date("2026-12-21T18:00:00Z");

function named(name: string) {
  const c = svc.listClients(T).find((x) => x.client.name.startsWith(name));
  if (!c) throw new Error("cliente semilla no encontrado: " + name);
  return c;
}
const tokenOf = (name: string) => named(name).client.accessToken;
const progressOf = (name: string) => svc.getClientSummary(T, named(name).client.id)!.progress!;
const statusOf = (name: string) => svc.getClientSummary(T, named(name).client.id)!;
const ex = (exerciseId: string, sets = 3, reps = "10", restSec: number | null = 60, note: string | null = null): RoutineExerciseInput => ({ exerciseId, sets, reps, restSec, note });
const routineInput = (over: Partial<RoutineInput> = {}): RoutineInput => ({
  name: "Rutina de prueba",
  weekdays: [2],
  exercises: [ex("Pushups"), ex("Plank", 3, "45 s", 30, " Core firme ")],
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("semilla (relativa a hoy, estados que salen de las reglas)", () => {
  it("coach Andrés con 8 clientes", () => {
    expect(svc.getDemoTrainerId()).toBe(T);
    expect(svc.getTrainer(T)).toMatchObject({ name: "Andrés Mora", sinpePhone: "8888-0000", merchantAccountId: "acct_mock_andres" });
    expect(svc.listClients(T).map((c) => c.client.name).sort()).toEqual(
      ["Andrea Jiménez", "Carolina Araya", "Daniel Quesada", "Esteban Rojas", "José Pablo Vargas", "Lucía Campos", "Mariana Solís", "Valeria Mora"],
    );
    expect(svc.today()).toBe("2026-12-21");
  });

  it("estados y textos de la fila", () => {
    const expected: Record<string, [string, string]> = {
      "Valeria Mora": ["al_dia", "Al día"],
      "Daniel Quesada": ["al_dia", "Al día"],
      "Mariana Solís": ["al_dia", "Al día"],
      "Andrea Jiménez": ["al_dia", "Al día"],
      "Carolina Araya": ["pendiente", "Vence mañana"],
      "Lucía Campos": ["pendiente", "SINPE por confirmar"],
      "José Pablo Vargas": ["pendiente", "SINPE por confirmar"],
      "Esteban Rojas": ["vencido", "Vencido hace 2 días"],
    };
    for (const s of svc.listClients(T)) expect([s.status, s.statusDetail]).toEqual(expected[s.client.name]);
    expect(svc.countClients(T)).toEqual({ todos: 8, al_dia: 4, pendiente: 3, vencido: 1 });
  });

  it("listClients ordena al día, pendientes y vencidos, y filtra", () => {
    const order = svc.listClients(T).map((c) => c.status);
    expect(order).toEqual(["al_dia", "al_dia", "al_dia", "al_dia", "pendiente", "pendiente", "pendiente", "vencido"]);
    expect(svc.listClients(T, "vencido").map((c) => c.client.name)).toEqual(["Esteban Rojas"]);
    expect(svc.listClients(T, "todos")).toHaveLength(8);
  });

  it("progreso y racha de cada cliente", () => {
    const expected: Record<string, [number, number, number]> = {
      // [asistidas, total, racha]
      Valeria: [5, 8, 5],
      Daniel: [7, 12, 7],
      Mariana: [2, 8, 2],
      Lucía: [8, 8, 8],
      "José Pablo": [12, 12, 12],
      Esteban: [8, 8, 8],
      Carolina: [7, 8, 7],
      Andrea: [4, 10, 4],
    };
    for (const [name, [attended, total, streak]] of Object.entries(expected)) {
      const p = progressOf(name);
      expect([p.attended, p.total, p.streak]).toEqual([attended, total, streak]);
      expect(p.used).toBe(attended);
      expect(p.remaining).toBe(total - attended);
    }
    const v = progressOf("Valeria");
    expect([v.booked, v.toBook]).toEqual([2, 1]);
  });

  it("paquetes con los precios y la vigencia del diseño", () => {
    const esteban = named("Esteban");
    expect(esteban.pkg).toMatchObject({ sessions: 8, priceCRC: 60_000, expiresOn: "2026-12-19", state: "pagado" });
    expect(named("Carolina").pkg).toMatchObject({ sessions: 8, priceCRC: 35_000, expiresOn: "2026-12-22" });
    expect(named("Andrea").pkg).toMatchObject({ sessions: 10, perWeek: null, priceCRC: 55_000 });
    expect(named("Esteban").amountDueCRC).toBe(45_000); // lo que cuesta renovar hoy su paquete de 8 (no lo que pagó antes)
    expect(named("Valeria").amountDueCRC).toBe(0);
  });

  it("SINPE por confirmar de Lucía y José Pablo, con su paquete nuevo pendiente", () => {
    const awaiting = svc.listAwaitingSinpe(T);
    expect(awaiting.map((a) => a.clientName).sort()).toEqual(["José Pablo Vargas", "Lucía Campos"]);
    for (const { payment } of awaiting) {
      expect(payment).toMatchObject({ status: "pending_confirmation", method: "sinpe", confirmedAt: null });
      expect(db().packages.find((p) => p.paymentId === payment.id)?.state).toBe("pendiente_sinpe");
    }
    // El paquete actual que se muestra es el último pagado (terminado), no el pendiente.
    expect(named("Lucía").pkg?.state).toBe("pagado");
  });

  it("agenda de hoy: 6:00, 7:30, 9:00 y 17:30 sin marcar", () => {
    const agenda = svc.listTodayAgenda(T);
    expect(agenda.map((a) => [a.session.start, a.clientName, a.session.focus, a.session.durationMin])).toEqual([
      ["06:00", "Valeria Mora", "Pecho y espalda", 60],
      ["07:30", "Daniel Quesada", "Pecho y tríceps", 60],
      ["09:00", "Mariana Solís", "Cuerpo completo", 45],
      ["17:30", "Esteban Rojas", "Espalda y bíceps", 60],
    ]);
    expect(agenda.every((a) => a.session.attendance === "sin_marcar")).toBe(true);
    expect(agenda[0].routineName).toBe("Tren superior A");
    expect(agenda.map((a) => a.end)).toEqual(["07:00", "08:30", "09:45", "18:30"]);
  });

  it("Valeria entrena lunes y jueves a las 6:00, la última pasada y las próximas", () => {
    const home = svc.getClientHome(tokenOf("Valeria"))!;
    expect(home.scheduleLabel).toBe("Lun y Jue · 6:00 a. m.");
    const valeria = db().sessions.filter((s) => s.clientId === named("Valeria").client.id);
    expect(valeria.filter((s) => s.attendance === "asistio").every((s) => [1, 4].includes(new Date(`${s.date}T12:00:00Z`).getUTCDay()) && s.start === "06:00")).toBe(true);
    expect(home.sessions.map((e) => e.session.date)).toEqual(["2026-12-21", "2026-12-24"]);
    expect(home.summary.progress?.toBook).toBe(1);
  });

  it("Mariana faltó ayer y no se descontó (ajuste propio)", () => {
    const missed = db().sessions.find((s) => s.clientId === named("Mariana").client.id && s.attendance === "no_asistio")!;
    expect(missed.date).toBe("2026-12-20");
    expect(missed.deducted).toBe(false);
    expect(progressOf("Mariana").used).toBe(2);
  });

  it("Valeria: tarjeta ••4417, mensaje reciente del coach, rutinas y favoritas", () => {
    const home = svc.getClientHome(tokenOf("Valeria"))!;
    expect(home.client).toMatchObject({ goal: "Bajar grasa", cardLast4: "4417" });
    expect(home.latestMessage).toMatchObject({ kind: "felicitacion", text: "¡5 seguidas, Valeria! Estoy muy orgulloso de vos, seguí así.", liked: false });
    expect(home.coachName).toBe("Andrés Mora");

    const routines = svc.listMyRoutines(tokenOf("Valeria"));
    expect(routines.map((r) => r.name)).toEqual(["Tren superior A", "Tren inferior"]); // la de hoy (lunes) primero
    expect(routines[0].weekdays).toEqual([1]);
    expect(routines[0].exercises).toHaveLength(3);
    expect(routines[0].exercises[0]).toMatchObject({ sets: 4, reps: "8", restSec: 90, note: "Bajá la barra controlado, sin rebotar." });
    expect(routines[0].exercises[1]).toMatchObject({ sets: 3, reps: "10", restSec: 75, note: "Apretá los omóplatos al final." });
    expect(routines[0].exercises[2]).toMatchObject({ sets: 3, reps: "12", restSec: 60, note: "Sin impulso con las piernas." });
    expect(routines[0].exercises.every((e) => e.name.length > 0 && e.instructions.length > 0 && e.muscle !== null)).toBe(true);
    expect(routines[1].weekdays).toEqual([4]);
    expect(routines[1].exercises).toHaveLength(5);

    const favs = svc.listFavorites(T);
    expect(favs.map((f) => f.name)).toEqual(["Tren superior A", "Tren inferior", "Cuerpo completo", "Glúteos y core"]);
    expect(favs[2]).toMatchObject({ durationMin: 45 });
    expect(favs[2].exercises).toHaveLength(6);
    expect(favs[3].exercises).toHaveLength(5);
  });

  it("medidas de Valeria jul→dic: peso, % de grasa y masa muscular", () => {
    const series = svc.listMeasureSeries(tokenOf("Valeria"));
    expect(series.map((s) => [s.key, s.label, s.unit])).toEqual([
      ["peso", "Peso", "kg"],
      ["grasa", "% de grasa", "%"],
      ["musculo", "Masa muscular", "kg"],
    ]);
    const ends = Object.fromEntries(series.map((s) => [s.key, [s.points[0].value, s.points[s.points.length - 1].value]]));
    expect(ends).toEqual({ peso: [78.9, 72.4], grasa: [31.5, 27.2], musculo: [28.1, 29.4] });
    for (const s of series) {
      expect(s.points.map((p) => p.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    }
  });

  it("paquetes a la venta y precio de sesión extra", () => {
    const offers = svc.listPackageOffers(T);
    expect(offers.map((o) => [o.sessions, o.perWeek, o.weeks, o.priceCRC])).toEqual([
      [8, 2, 4, 45_000],
      [12, 3, 4, 60_000],
      [10, null, 8, 55_000],
    ]);
    expect(svc.getExtraSessionPrice(T)).toBe(12_000);
  });

  it("biblioteca de 107 ejercicios", () => {
    expect(svc.countLibrary(T)).toBe(107);
  });

  it("el total del mes y el % salen de pagos reales y son coherentes con 8 clientes", () => {
    const d = svc.getDashboard(T);
    const sumMonth = (month: string) =>
      svc.listPayments(T).filter((p) => p.status === "paid" && crDate(p.confirmedAt!).startsWith(month)).reduce((a, p) => a + p.amountCRC, 0);
    expect(d.month).toBe("2026-12");
    expect(d.collectedCRC).toBe(sumMonth("2026-12"));
    expect(d.previousCRC).toBe(sumMonth("2026-11"));
    expect(d.collectedCRC).toBe(svc.monthTotal(T, "2026-12"));
    expect(d.changePct).toBe(changePct(d.collectedCRC, d.previousCRC));
    expect(d.collectedCRC).toBeGreaterThan(0);
    expect(d.previousCRC).toBeGreaterThan(0);
    // Con 8 clientes no puede pasar de ocho paquetes de ₡60.000.
    expect(d.collectedCRC).toBeLessThanOrEqual(8 * 60_000);
    expect(d.collectedCRC).not.toBe(1_185_000);
    // Historial en meses anteriores.
    for (const m of ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]) expect(svc.monthTotal(T, m)).toBeGreaterThan(0);
  });

  it("el panel junta agenda, sugerencias, SINPE, pendientes y notificaciones", () => {
    const d = svc.getDashboard(T);
    expect(d.agenda).toHaveLength(4);
    expect(d.awaitingSinpe).toHaveLength(2);
    expect(d.pending.map((c) => c.client.name)).toEqual(["Carolina Araya", "Esteban Rojas"]); // sin los de SINPE por confirmar
    expect(d.hasNotifications).toBe(true);
    expect(d.suggestions.length).toBeGreaterThan(0);
  });
});

describe("reloj de la demo", () => {
  it("advanceDemoClock valida y mueve los estados por las reglas", () => {
    expect(() => svc.advanceDemoClock(0)).toThrow();
    expect(() => svc.advanceDemoClock(1.5)).toThrow();
    expect(() => svc.advanceDemoClock(-1)).toThrow();
    expect(svc.advanceDemoClock(1)).toBe("2026-12-22");
    expect(statusOf("Carolina")).toMatchObject({ status: "pendiente", statusDetail: "Vence hoy" });
    expect(statusOf("Esteban").statusDetail).toBe("Vencido hace 3 días");
    svc.advanceDemoClock(1);
    expect(statusOf("Carolina")).toMatchObject({ status: "vencido", statusDetail: "Vencido hace 1 día" });
    svc.advanceDemoClock(30);
    expect(svc.today()).toBe("2027-01-22");
  });

  it("con 'vence en 2 días' el estado es pendiente", () => {
    // Valeria vence el 30/12 (inicio 3/12 + 28 días − 1).
    svc.advanceDemoClock(6);
    expect(statusOf("Valeria").status).toBe("al_dia"); // quedan 3 días
    svc.advanceDemoClock(1);
    expect(statusOf("Valeria")).toMatchObject({ status: "pendiente", statusDetail: "Vence en 2 días" });
  });

  it("setDemoTime congela la hora del día de Costa Rica", () => {
    expect(svc.getDemoTime()).toBeNull();
    svc.setDemoTime("07:10");
    expect(svc.getDemoTime()).toBe("07:10");
    expect(svc.now().toISOString()).toBe("2026-12-21T13:10:00.000Z");
    svc.advanceDemoClock(1);
    expect(svc.today()).toBe("2026-12-22");
    expect(svc.now().toISOString()).toBe("2026-12-22T13:10:00.000Z");
    expect(() => svc.setDemoTime("25:00")).toThrow();
    expect(() => svc.setDemoTime("7:10")).toThrow();
    svc.setDemoTime(null);
    expect(svc.getDemoTime()).toBeNull();
    expect(svc.now().toISOString()).toBe("2026-12-22T18:00:00.000Z");
  });

  it("subscribe avisa y getStoreVersion sube en cada mutación", () => {
    const listener = vi.fn();
    const unsubscribe = svc.subscribe(listener);
    const v0 = svc.getStoreVersion();
    svc.advanceDemoClock(1);
    expect(svc.getStoreVersion()).toBeGreaterThan(v0);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    svc.advanceDemoClock(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it("resetDemo vuelve a la semilla, al reloj y a la hora reales", () => {
    svc.advanceDemoClock(9);
    svc.setDemoTime("08:00");
    svc.setActiveClientToken(tokenOf("Daniel"));
    svc.updateTrainerSettings(T, { whatsappOnOverdue: false });
    svc.resetDemo();
    expect(svc.today()).toBe("2026-12-21");
    expect(svc.getDemoTime()).toBeNull();
    expect(svc.getTrainerSettings(T).whatsappOnOverdue).toBe(true);
    expect(svc.getClientHome(svc.getActiveClientToken())!.client.name).toBe("Valeria Mora");
  });
});

describe("agenda y asistencia", () => {
  it("timing y 'necesita asistencia' siguen la hora congelada", () => {
    svc.setDemoTime("05:00");
    let agenda = svc.listTodayAgenda(T);
    expect(agenda.map((a) => a.timing)).toEqual(["next", "later", "later", "later"]);
    expect(agenda.some((a) => a.needsAttendance)).toBe(false);
    svc.setDemoTime("06:30");
    agenda = svc.listTodayAgenda(T);
    expect(agenda.map((a) => a.timing)).toEqual(["now", "next", "later", "later"]);
    expect(agenda[0].needsAttendance).toBe(true);
    svc.setDemoTime("07:10");
    agenda = svc.listTodayAgenda(T);
    expect(agenda.map((a) => a.timing)).toEqual(["past", "next", "later", "later"]);
    expect(agenda.map((a) => a.needsAttendance)).toEqual([true, false, false, false]);
    svc.setDemoTime("20:00");
    expect(svc.listTodayAgenda(T).map((a) => a.timing)).toEqual(["past", "past", "past", "past"]);
  });

  it("no se puede marcar una sesión que no empezó", () => {
    svc.setDemoTime("05:00");
    const id = svc.listTodayAgenda(T)[0].session.id;
    expect(() => svc.markAttendance(T, id, "asistio")).toThrow(/todavía no empieza/);
    expect(() => svc.markAttendance(T, "ses_inexistente", "asistio")).toThrow();
  });

  it("'Asistió' suma a la racha y se puede deshacer", () => {
    svc.setDemoTime("07:10");
    const id = svc.listTodayAgenda(T)[0].session.id;
    svc.markAttendance(T, id, "asistio");
    expect(progressOf("Valeria")).toMatchObject({ attended: 6, streak: 6, used: 6, remaining: 2, booked: 1 });
    expect(svc.listTodayAgenda(T)[0]).toMatchObject({ needsAttendance: false });
    svc.markAttendance(T, id, "sin_marcar");
    expect(progressOf("Valeria")).toMatchObject({ attended: 5, used: 5, remaining: 3, booked: 2 });
    expect(svc.listTodayAgenda(T)[0].needsAttendance).toBe(true);
  });

  it("'No asistió' descuenta con el ajuste del coach (por defecto) y se puede corregir", () => {
    svc.setDemoTime("07:10");
    const id = svc.listTodayAgenda(T)[0].session.id;
    svc.markAttendance(T, id, "no_asistio");
    expect(progressOf("Valeria")).toMatchObject({ attended: 5, streak: 5, used: 6, remaining: 2 });
    expect(db().sessions.find((s) => s.id === id)!.deducted).toBe(true);
    svc.markAttendance(T, id, "asistio"); // corregir
    expect(progressOf("Valeria")).toMatchObject({ attended: 6, used: 6 });
    expect(db().sessions.find((s) => s.id === id)!.deducted).toBe(false);
  });

  it("'No asistió' sin descuento si el coach lo apaga", () => {
    svc.setDemoTime("07:10");
    svc.updateTrainerSettings(T, { deductOnNoShow: false });
    const id = svc.listTodayAgenda(T)[0].session.id;
    svc.markAttendance(T, id, "no_asistio");
    expect(progressOf("Valeria")).toMatchObject({ attended: 5, used: 5, remaining: 3 });
  });

  it("el ajuste del cliente gana sobre el del coach, en los dos sentidos", () => {
    svc.setDemoTime("07:10");
    const id = svc.listTodayAgenda(T)[0].session.id;
    svc.setClientDeductOnNoShow(T, named("Valeria").client.id, false);
    svc.markAttendance(T, id, "no_asistio");
    expect(progressOf("Valeria").used).toBe(5);
    svc.markAttendance(T, id, "sin_marcar");
    svc.updateTrainerSettings(T, { deductOnNoShow: false });
    svc.setClientDeductOnNoShow(T, named("Valeria").client.id, true);
    svc.markAttendance(T, id, "no_asistio");
    expect(progressOf("Valeria").used).toBe(6);
    expect(() => svc.setClientDeductOnNoShow(FAKE, named("Valeria").client.id, null)).toThrow();
  });

  it("al terminar de asistir, el estado sigue las reglas (le queda 1 sesión → pendiente)", () => {
    svc.setDemoTime("07:10");
    const id = svc.listTodayAgenda(T)[1].session.id; // Daniel 7:30 aún no empezó
    expect(() => svc.markAttendance(T, id, "asistio")).toThrow();
    svc.setDemoTime("08:00");
    svc.markAttendance(T, id, "asistio");
    expect(progressOf("Daniel").attended).toBe(8);
  });
});

describe("espacios libres y agendar", () => {
  it("listFreeSlots excluye ocupados de cualquier cliente y los que ya pasaron", () => {
    svc.setDemoTime("05:00");
    const slots = svc.listFreeSlots(tokenOf("Valeria"), "2026-12-21", 1);
    expect(slots.map((s) => s.start)).toEqual(["10:30", "16:00"]); // 6:00, 7:30, 9:00 y 17:30 están ocupados
    svc.setDemoTime("12:00");
    expect(svc.listFreeSlots(tokenOf("Valeria"), "2026-12-21", 1).map((s) => s.start)).toEqual(["16:00"]);
  });

  it("solo ofrece lunes a sábado", () => {
    const slots = svc.listFreeSlots(tokenOf("Valeria"), "2026-12-26", 3); // sáb, dom, lun
    expect(new Set(slots.map((s) => s.date))).toEqual(new Set(["2026-12-26", "2026-12-28"]));
    expect(slots.filter((s) => s.date === "2026-12-28")).toHaveLength(6);
    expect(slots[0].durationMin).toBe(60);
  });

  it("valida los parámetros", () => {
    expect(() => svc.listFreeSlots(tokenOf("Valeria"), "21/12/2026", 3)).toThrow();
    expect(() => svc.listFreeSlots(tokenOf("Valeria"), "2026-12-21", 0)).toThrow();
    expect(() => svc.listFreeSlots("token-malo", "2026-12-21", 3)).toThrow();
  });

  it("agendar no descuenta; baja las sesiones por agendar", () => {
    const entry = svc.bookSession(tokenOf("Valeria"), "2026-12-22", "06:00");
    expect(entry.session).toMatchObject({ date: "2026-12-22", start: "06:00", attendance: "sin_marcar", durationMin: 60 });
    expect(entry.end).toBe("07:00");
    expect(entry.clientName).toBe("Valeria Mora");
    expect(progressOf("Valeria")).toMatchObject({ booked: 3, toBook: 0, remaining: 3, used: 5 });
    // Ese espacio ya no aparece para nadie.
    expect(svc.listFreeSlots(tokenOf("Daniel"), "2026-12-22", 1).map((s) => s.start)).not.toContain("06:00");
  });

  it("sin sesiones por agendar → Error", () => {
    expect(() => svc.bookSession(tokenOf("Valeria"), "2026-12-22", "06:00")).not.toThrow();
    expect(() => svc.bookSession(tokenOf("Valeria"), "2026-12-23", "06:00")).toThrow(/todas las sesiones/);
  });

  it("paquete terminado → Error que pide renovar", () => {
    expect(() => svc.bookSession(tokenOf("Lucía"), "2026-12-22", "06:00")).toThrow(/Renovalo/);
  });

  it("espacio ocupado, horario inexistente y horario pasado → Error", () => {
    expect(() => svc.bookSession(tokenOf("Daniel"), "2026-12-24", "06:00")).toThrow(/no está disponible/); // ocupado por Valeria
    expect(() => svc.bookSession(tokenOf("Daniel"), "2026-12-22", "06:15")).toThrow(/no está disponible/);
    expect(() => svc.bookSession(tokenOf("Daniel"), "2026-12-27", "06:00")).toThrow(/no está disponible/); // domingo
    expect(() => svc.bookSession(tokenOf("Daniel"), "2026-12-21", "10:30")).toThrow(/ya pasó/); // son las 12:00
    expect(() => svc.bookSession(tokenOf("Daniel"), "2026-12-18", "10:30")).toThrow(/ya pasó/);
  });

  it("no se agenda después del vencimiento ni con el paquete sin pagar", () => {
    expect(() => svc.bookSession(tokenOf("Carolina"), "2026-12-23", "06:00")).toThrow(/vencimiento/);
    expect(() => svc.bookSession(tokenOf("Carolina"), "2026-12-22", "06:00")).not.toThrow();
    const andrea = named("Andrea").client;
    db().packages.filter((p) => p.clientId === andrea.id).forEach((p) => (p.state = "pendiente_sinpe"));
    expect(() => svc.bookSession(andrea.accessToken, "2026-12-23", "10:30")).toThrow(/todavía no está pagado/);
  });

  it("tomar el espacio con la rutina del día", () => {
    // Valeria (lunes: Tren superior A). Se libera su cupo marcando la sesión de hoy.
    svc.setDemoTime("07:10");
    svc.markAttendance(T, svc.listTodayAgenda(T)[0].session.id, "asistio");
    const entry = svc.bookSession(tokenOf("Valeria"), "2026-12-28", "06:00"); // lunes
    expect(entry.routineName).toBe("Tren superior A");
    expect(entry.session.focus).toBe("Tren superior A");
  });
});

describe("compra con tarjeta (pasarela simulada y webhook firmado)", () => {
  it("renovar con tarjeta deja pagado el paquete nuevo, con comisiones", async () => {
    const before = svc.monthTotal(T, "2026-12");
    const payment = await svc.buyPackage(tokenOf("Esteban"), "offer_8", "card");
    expect(payment).toMatchObject({ kind: "paquete", method: "card", status: "paid", amountCRC: 45_000 });
    expect(payment.reference).toMatch(/^ch_mock_/);
    expect(payment.fees).toEqual({ gatewayFeeCRC: 1575, platformFeeCRC: 450, netToTrainerCRC: 42_975 });
    expect(payment.confirmedAt).not.toBeNull();
    const s = statusOf("Esteban");
    expect(s).toMatchObject({ status: "al_dia", statusDetail: "Al día", amountDueCRC: 0 });
    expect(s.pkg).toMatchObject({ sessions: 8, extraSessions: 0, startDate: "2026-12-21", expiresOn: "2027-01-17", state: "pagado", priceCRC: 45_000 });
    expect(s.progress).toMatchObject({ attended: 0, used: 0, remaining: 8, streak: 0 });
    expect(svc.monthTotal(T, "2026-12")).toBe(before + 45_000);
    expect(svc.getClientPackage(tokenOf("Esteban"))!.payments[0].id).toBe(payment.id);
  });

  it("no guarda datos de tarjeta, solo los últimos 4 y el id del cargo", async () => {
    await svc.buyPackage(tokenOf("Esteban"), "offer_12", "card");
    expect(JSON.stringify(db())).not.toMatch(/\b\d{13,19}\b/);
    expect(named("Esteban").client.cardLast4).toBe("9033");
  });

  it("sin tarjeta guardada → Error; oferta inexistente y método inválido → Error", async () => {
    await expect(svc.buyPackage(tokenOf("Mariana"), "offer_8", "card")).rejects.toThrow(/tarjeta/);
    await expect(svc.buyPackage(tokenOf("Esteban"), "offer_x", "card")).rejects.toThrow();
    await expect(svc.buyPackage(tokenOf("Esteban"), "offer_8", "bitcoin" as never)).rejects.toThrow();
    await expect(svc.buyPackage("token-malo", "offer_8", "card")).rejects.toThrow();
  });

  it("si el paquete anterior seguía vigente, las sesiones sin usar se suman como extras", async () => {
    const before = progressOf("Daniel"); // 12, 7 usadas, 5 por usar, 3 agendadas
    expect(before).toMatchObject({ remaining: 5, booked: 3 });
    await svc.buyPackage(tokenOf("Daniel"), "offer_12", "card");
    const s = statusOf("Daniel");
    expect(s.pkg).toMatchObject({ sessions: 12, extraSessions: 5, startDate: "2026-12-21" });
    expect(s.progress).toMatchObject({ total: 17, attended: 0, remaining: 17 });
    expect(s.progress!.booked).toBe(2); // las agendadas a futuro pasan al paquete nuevo; la de hoy (ya empezó) queda en el anterior
  });

  it("paquete vencido no suma sesiones", async () => {
    await svc.buyPackage(tokenOf("Esteban"), "offer_8", "card");
    expect(statusOf("Esteban").pkg!.extraSessions).toBe(0);
  });

  it("sesión extra: suma 1 al paquete actual con cobro aparte", async () => {
    const payment = await svc.buyExtraSession(tokenOf("Valeria"));
    expect(payment).toMatchObject({ kind: "sesion_extra", method: "card", status: "paid", amountCRC: 12_000 });
    expect(statusOf("Valeria").pkg!.extraSessions).toBe(1);
    expect(progressOf("Valeria")).toMatchObject({ total: 9, remaining: 4 });
    expect(svc.monthTotal(T, "2026-12")).toBe(svc.getDashboard(T).collectedCRC);
  });

  it("sesión extra: sin tarjeta o sin paquete pagado → Error", async () => {
    await expect(svc.buyExtraSession(tokenOf("Mariana"))).rejects.toThrow(/tarjeta/);
    const andrea = named("Andrea").client;
    db().packages.filter((p) => p.clientId === andrea.id).forEach((p) => (p.state = "pendiente_sinpe"));
    await expect(svc.buyExtraSession(andrea.accessToken)).rejects.toThrow(/paquete pagado/);
  });

  it("dos toques seguidos no cobran dos veces", async () => {
    const results = await Promise.allSettled([svc.buyPackage(tokenOf("Esteban"), "offer_8", "card"), svc.buyPackage(tokenOf("Esteban"), "offer_8", "card")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(svc.listPayments(T, named("Esteban").client.id).filter((p) => p.createdAt >= NOW.toISOString() && p.status === "paid")).toHaveLength(1);
  });
});

describe("webhook firmado e idempotencia", () => {
  /** Deja un cargo con tarjeta en espera (como lo deja la pasarela antes del webhook) y devuelve el evento. */
  async function pendingCharge(name = "Esteban", offerId = "offer_8") {
    const s = db();
    const client = named(name).client;
    const offer = s.offers.find((o) => o.id === offerId)!;
    const paymentId = newId("pay");
    const input: ChargeInput = { trainer: s.trainer, client, amountCRC: offer.priceCRC, kind: "paquete", description: "Paquete", paymentId };
    const charge = await getPaymentProvider().createCharge(input);
    s.payments.push({
      id: paymentId,
      trainerId: T,
      clientId: client.id,
      kind: "paquete",
      amountCRC: offer.priceCRC,
      method: "card",
      status: "pending_confirmation",
      reference: charge.chargeId,
      fees: null,
      createdAt: new Date().toISOString(),
      confirmedAt: null,
    });
    s.cardIntents[paymentId] = { kind: "paquete", offerId };
    return { input, charge, paymentId, event: buildChargeEvent(input, charge, "payment.succeeded", "evt_fijo_1") };
  }
  async function deliver(event: ReturnType<typeof buildChargeEvent>) {
    const { rawBody, headers } = await signEvent(event);
    return processWebhookEvent(await getPaymentProvider().verifyWebhook(rawBody, headers));
  }
  const paidCount = (name: string) => svc.listPayments(T, named(name).client.id).filter((p) => p.status === "paid" && p.createdAt >= NOW.toISOString()).length;

  it("firma válida: pago pagado y paquete nuevo pagado", async () => {
    const { event, paymentId } = await pendingCharge();
    expect(await deliver(event)).toEqual({ duplicate: false });
    const payment = svc.listPayments(T).find((p) => p.id === paymentId)!;
    expect(payment).toMatchObject({ status: "paid", method: "card" });
    expect(payment.confirmedAt).not.toBeNull();
    expect(payment.fees!.netToTrainerCRC).toBe(45_000 - 1575 - 450);
    expect(statusOf("Esteban").status).toBe("al_dia");
    expect(db().processedEvents.has("evt_fijo_1")).toBe(true);
  });

  it("procesar dos veces el mismo evento no duplica nada", async () => {
    const { event } = await pendingCharge();
    const packagesBefore = db().packages.length;
    expect(await deliver(event)).toEqual({ duplicate: false });
    expect(await deliver(event)).toEqual({ duplicate: true });
    expect(await deliver(event)).toEqual({ duplicate: true });
    expect(paidCount("Esteban")).toBe(1);
    expect(db().packages.length).toBe(packagesBefore + 1);
    expect(statusOf("Esteban").pkg!.extraSessions).toBe(0);
  });

  it("otro evento sobre un pago ya liquidado tampoco hace nada", async () => {
    const { input, charge, event } = await pendingCharge();
    await deliver(event);
    const again = buildChargeEvent(input, charge, "payment.succeeded", "evt_distinto");
    expect(await deliver(again)).toEqual({ duplicate: true });
    expect(paidCount("Esteban")).toBe(1);
  });

  it("firma inválida se rechaza y no cambia nada", async () => {
    const { event, paymentId } = await pendingCharge();
    const raw = JSON.stringify(event);
    const provider = getPaymentProvider();
    await expect(provider.verifyWebhook(raw, new Headers({ [MOCK_SIGNATURE_HEADER]: "0".repeat(64) }))).rejects.toThrow(InvalidSignatureError);
    await expect(provider.verifyWebhook(raw, new Headers({ [MOCK_SIGNATURE_HEADER]: "zzz" }))).rejects.toThrow(InvalidSignatureError);
    await expect(provider.verifyWebhook(raw, new Headers())).rejects.toThrow(InvalidSignatureError);
    const sig = await signPayload(raw);
    await expect(provider.verifyWebhook(raw + " ", new Headers({ [MOCK_SIGNATURE_HEADER]: sig }))).rejects.toThrow(InvalidSignatureError);
    await expect(provider.verifyWebhook(raw, new Headers({ [MOCK_SIGNATURE_HEADER]: await signPayload(raw, "otro-secreto") }))).rejects.toThrow(InvalidSignatureError);
    expect(svc.listPayments(T).find((p) => p.id === paymentId)!.status).toBe("pending_confirmation");
    expect(statusOf("Esteban").status).toBe("vencido");
  });

  it("la firma usa HMAC-SHA256 con el secreto demo-secret", async () => {
    const sig = await signPayload("hola");
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(sig).toBe(await signPayload("hola", "demo-secret"));
    expect(sig).not.toBe(await signPayload("hola", "otro"));
  });

  it("monto, cuenta o cliente que no corresponden → WebhookPayloadError", async () => {
    const { event } = await pendingCharge();
    await expect(deliver({ ...event, id: "e1", data: { ...event.data, amountCRC: 1 } })).rejects.toThrow(WebhookPayloadError);
    await expect(deliver({ ...event, id: "e2", data: { ...event.data, merchantAccountId: "acct_otro" } })).rejects.toThrow(WebhookPayloadError);
    await expect(deliver({ ...event, id: "e3", data: { ...event.data, clientId: named("Daniel").client.id } })).rejects.toThrow(WebhookPayloadError);
    await expect(deliver({ ...event, id: "e4", data: { ...event.data, paymentId: "pay_no_existe" } })).rejects.toThrow(WebhookPayloadError);
    expect(statusOf("Esteban").status).toBe("vencido");
  });

  it("cuerpo que no es JSON o no es un evento → WebhookPayloadError", async () => {
    const provider = getPaymentProvider();
    const sign = async (raw: string) => new Headers({ [MOCK_SIGNATURE_HEADER]: await signPayload(raw) });
    await expect(provider.verifyWebhook("no json", await sign("no json"))).rejects.toThrow(WebhookPayloadError);
    await expect(provider.verifyWebhook("{}", await sign("{}"))).rejects.toThrow(WebhookPayloadError);
  });

  it("payment.failed deja el pago fallido y no crea paquete", async () => {
    const { input, charge } = await pendingCharge();
    const failed = buildChargeEvent(input, charge, "payment.failed", "evt_fail");
    const packagesBefore = db().packages.length;
    await deliver(failed);
    expect(svc.listPayments(T).find((p) => p.id === input.paymentId)!.status).toBe("failed");
    expect(db().packages.length).toBe(packagesBefore);
    expect(statusOf("Esteban").status).toBe("vencido");
  });
});

describe("SINPE Móvil", () => {
  it("reportar deja 'SINPE por confirmar' y bloquea otro pago", async () => {
    const payment = await svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "AB123456");
    expect(payment).toMatchObject({ method: "sinpe", status: "pending_confirmation", reference: "AB123456", amountCRC: 45_000, fees: null });
    expect(statusOf("Carolina")).toMatchObject({ status: "pendiente", statusDetail: "SINPE por confirmar", amountDueCRC: 0 });
    const view = svc.getClientPackage(tokenOf("Carolina"))!;
    expect(view.pendingPayment?.id).toBe(payment.id);
    expect(view.coachSinpe).toBe("8888-0000");
    expect(svc.listAwaitingSinpe(T).map((a) => a.clientName)).toContain("Carolina Araya");
    expect(db().packages.some((p) => p.paymentId === payment.id && p.state === "pendiente_sinpe")).toBe(true);
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "ZZ999999")).rejects.toThrow(/por confirmar/);
  });

  it("con un SINPE por confirmar tampoco se puede pagar con tarjeta ni sesión extra", async () => {
    await svc.buyPackage(tokenOf("Esteban"), "offer_8", "sinpe", "ESTE123456");
    await expect(svc.buyPackage(tokenOf("Esteban"), "offer_8", "card")).rejects.toThrow(/por confirmar/);
    await expect(svc.buyExtraSession(tokenOf("Esteban"))).rejects.toThrow();
  });

  it("referencia inválida o repetida → Error (la repetida, aunque sea de otro cliente)", async () => {
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe")).rejects.toThrow(/entre 6 y 30/);
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "123")).rejects.toThrow(/entre 6 y 30/);
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "AB 1234 56")).rejects.toThrow();
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "SINPE48214410")).rejects.toThrow(/ya fue usada/);
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "sinpe48214410")).rejects.toThrow(/ya fue usada/);
    await svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "UNICA12345");
    await expect(svc.buyPackage(tokenOf("Esteban"), "offer_8", "sinpe", "unica12345")).rejects.toThrow(/ya fue usada/);
  });

  it("confirmar: pago pagado, paquete pagado, sesiones sin usar suman, entra al total del mes", async () => {
    const payment = await svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "CARO123456");
    const before = svc.monthTotal(T, "2026-12");
    const confirmed = svc.confirmSinpe(T, payment.id);
    expect(confirmed).toMatchObject({ status: "paid", id: payment.id });
    expect(confirmed.confirmedAt).not.toBeNull();
    const s = statusOf("Carolina");
    expect(s).toMatchObject({ status: "al_dia", statusDetail: "Al día" });
    expect(s.pkg).toMatchObject({ state: "pagado", sessions: 8, extraSessions: 1, startDate: "2026-12-21", expiresOn: "2027-01-17" });
    expect(s.progress).toMatchObject({ total: 9, remaining: 9 });
    expect(svc.monthTotal(T, "2026-12")).toBe(before + 45_000);
    expect(svc.listAwaitingSinpe(T).some((a) => a.payment.id === payment.id)).toBe(false);
    expect(() => svc.confirmSinpe(T, payment.id)).toThrow(/ya no está por confirmar/);
    expect(() => svc.rejectSinpe(T, payment.id)).toThrow();
  });

  it("confirmar el SINPE de la semilla (Lucía)", () => {
    const pay = svc.listAwaitingSinpe(T).find((a) => a.clientName === "Lucía Campos")!.payment;
    svc.confirmSinpe(T, pay.id);
    const s = statusOf("Lucía");
    expect(s.status).toBe("al_dia");
    expect(s.pkg).toMatchObject({ sessions: 8, extraSessions: 0, state: "pagado" });
    expect(s.progress).toMatchObject({ attended: 0, remaining: 8 });
    expect(svc.listAwaitingSinpe(T)).toHaveLength(1);
  });

  it("rechazar ('No me llegó'): pago fallido, el paquete pendiente se descarta y puede volver a pagar", async () => {
    const payment = await svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "CARO123456");
    const rejected = svc.rejectSinpe(T, payment.id);
    expect(rejected.status).toBe("failed");
    expect(db().packages.some((p) => p.paymentId === payment.id)).toBe(false);
    expect(statusOf("Carolina")).toMatchObject({ status: "pendiente", statusDetail: "Vence mañana" });
    expect(svc.getClientPackage(tokenOf("Carolina"))!.pendingPayment).toBeNull();
    await expect(svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "CARO123456")).resolves.toMatchObject({ status: "pending_confirmation" });
  });

  it("no se confirma ni rechaza un pago de otro coach o inexistente", () => {
    const pay = svc.listAwaitingSinpe(T)[0].payment;
    expect(() => svc.confirmSinpe(FAKE, pay.id)).toThrow();
    expect(() => svc.rejectSinpe(FAKE, pay.id)).toThrow();
    expect(() => svc.confirmSinpe(T, "pay_no_existe")).toThrow(/no encontrado/);
    expect(svc.listAwaitingSinpe(T)).toHaveLength(2);
  });
});

describe("modo Demo: simular cobros", () => {
  it("cobro con tarjeta: el primer cliente con tarjeta vencido o pendiente", async () => {
    const result = await svc.demoSimulateCardCharge();
    expect(result).toEqual({ clientName: "Esteban Rojas", amountCRC: 45_000 });
    expect(statusOf("Esteban").status).toBe("al_dia");
    expect(await svc.demoSimulateCardCharge()).toBeNull(); // Carolina no tiene tarjeta
  });

  it("SINPE recibido: pendientes y vencidos sin SINPE en curso, uno a la vez", () => {
    expect(svc.demoSimulateSinpe()).toEqual({ clientName: "Carolina Araya", amountCRC: 45_000 });
    expect(statusOf("Carolina").statusDetail).toBe("SINPE por confirmar");
    expect(svc.demoSimulateSinpe()).toEqual({ clientName: "Esteban Rojas", amountCRC: 45_000 });
    expect(svc.demoSimulateSinpe()).toBeNull();
    expect(svc.listAwaitingSinpe(T)).toHaveLength(4);
    // Las referencias generadas son válidas y distintas.
    const refs = svc.listAwaitingSinpe(T).map((a) => a.payment.reference);
    expect(new Set(refs).size).toBe(4);
  });
});

describe("clientes nuevos y ajustes del cliente", () => {
  it("createClient con paquete inicial pagado", () => {
    const client = svc.createClient(T, { name: " Paola Ruiz ", whatsapp: "8777-1234", goal: "Tonificar", offerId: "offer_12", method: "sinpe" });
    expect(client).toMatchObject({ name: "Paola Ruiz", whatsapp: "+50687771234", goal: "Tonificar", preferredMethod: "sinpe", cardLast4: null, trainerId: T });
    expect(client.accessToken.length).toBeGreaterThan(20);
    const s = svc.getClientSummary(T, client.id)!;
    expect(s).toMatchObject({ status: "al_dia", statusDetail: "Al día" });
    expect(s.pkg).toMatchObject({ sessions: 12, priceCRC: 60_000, state: "pagado", startDate: "2026-12-21" });
    const pay = svc.listPayments(T, client.id);
    expect(pay).toHaveLength(1);
    expect(pay[0]).toMatchObject({ status: "paid", method: "sinpe", amountCRC: 60_000, kind: "paquete" });
    expect(svc.countClients(T).todos).toBe(9);
    expect(svc.getClientHome(client.accessToken)!.client.name).toBe("Paola Ruiz");
  });

  it("createClient con tarjeta guarda los últimos 4 y comisiones", () => {
    const client = svc.createClient(T, { name: "Luis Mora", whatsapp: "+506 8666 0000", goal: "Ganar músculo", offerId: "offer_8", method: "card" });
    expect(client.cardLast4).toMatch(/^\d{4}$/);
    expect(svc.listPayments(T, client.id)[0].fees).not.toBeNull();
  });

  it("createClient valida nombre, WhatsApp, paquete y método", () => {
    const base = { name: "Ana", whatsapp: "8888-7777", goal: "Tonificar" as const, offerId: "offer_8", method: "card" as const };
    expect(() => svc.createClient(T, { ...base, name: "  " })).toThrow(/nombre/);
    expect(() => svc.createClient(T, { ...base, whatsapp: "123" })).toThrow(/WhatsApp/);
    expect(() => svc.createClient(T, { ...base, offerId: "nada" })).toThrow(/paquete/);
    expect(() => svc.createClient(T, { ...base, method: "efectivo" as never })).toThrow();
    expect(() => svc.createClient(FAKE, base)).toThrow();
    expect(svc.countClients(T).todos).toBe(8);
  });

  it("updateClientSettings y setClientGoal", () => {
    const tk = tokenOf("Valeria");
    expect(svc.updateClientSettings(tk, { paymentReminders: false, sinpePhone: "88881234" })).toMatchObject({ paymentReminders: false, sinpePhone: "8888-1234" });
    expect(svc.updateClientSettings(tk, { preferredMethod: "sinpe" }).preferredMethod).toBe("sinpe");
    expect(() => svc.updateClientSettings(tk, { sinpePhone: "123" })).toThrow();
    expect(() => svc.updateClientSettings(tk, { preferredMethod: "efectivo" as never })).toThrow();
    expect(() => svc.updateClientSettings(tokenOf("Mariana"), { preferredMethod: "card" })).toThrow(/tarjeta/);
    svc.setClientGoal(tk, "Ganar músculo");
    expect(svc.getClientHome(tk)!.client.goal).toBe("Ganar músculo");
    expect(() => svc.setClientGoal(tk, "Volar" as never)).toThrow();
  });

  it("cliente activo de la demo", () => {
    expect(svc.getActiveClientToken()).toBe(tokenOf("Valeria"));
    const list = svc.listDemoClients();
    expect(list).toHaveLength(8);
    expect(list.find((c) => c.name === "Esteban Rojas")!.status).toBe("vencido");
    svc.setActiveClientToken(tokenOf("Daniel"));
    expect(svc.getActiveClientToken()).toBe(tokenOf("Daniel"));
    expect(() => svc.setActiveClientToken("token-malo")).toThrow();
    expect(svc.getActiveClientToken()).toBe(tokenOf("Daniel"));
  });
});

describe("mensajes del coach", () => {
  it("banco de Flexivo: al menos 6 felicitaciones y 4 recordatorios, todos con {nombre}", () => {
    const fel = svc.listMessageTemplates(T, "felicitacion");
    const rec = svc.listMessageTemplates(T, "recordatorio");
    expect(fel.length).toBeGreaterThanOrEqual(6);
    expect(rec.length).toBeGreaterThanOrEqual(4);
    for (const t of [...fel, ...rec]) {
      expect(t.text).toContain("{nombre}");
      expect(t.trainerId).toBeNull();
    }
    expect(fel.map((t) => t.text)).toContain("¡Ya pasaste la mitad del paquete, {nombre}! Estoy muy orgulloso de vos, seguí así.");
    expect(rec.map((t) => t.text)).toContain("Te extrañé ayer, {nombre}. ¿Agendamos otra sesión esta semana?");
    expect(svc.listMessageTemplates(T)).toHaveLength(fel.length + rec.length);
    expect(Object.keys(fel[0]).sort()).toEqual(["id", "kind", "text", "trainerId"]);
  });

  it("sugerencias de la semilla: completar paquete y falta de ayer", () => {
    const s = svc.listMessageSuggestions(T);
    expect(s.map((x) => [x.clientName, x.kind, x.reason])).toEqual([
      ["José Pablo Vargas", "felicitacion", "Completó 12 de 12 sesiones"],
      ["Lucía Campos", "felicitacion", "Completó 8 de 8 sesiones"],
      ["Mariana Solís", "recordatorio", "Faltó a su sesión de ayer"],
    ]);
    const mariana = s[2];
    expect(mariana.text).toBe("Te extrañé ayer, Mariana. ¿Agendamos otra sesión esta semana?");
    expect(mariana.id).toBe(`${named("Mariana").client.id}:Faltó a su sesión de ayer`);
    expect(s.every((x) => x.sent === null && !x.text.includes("{nombre}"))).toBe(true);
  });

  it("felicitación al llegar a la mitad usa el mensaje de la mitad", () => {
    // Daniel: deja 5 asistidas viejas y marca la de hoy → 6 de 12 (la mitad) con una asistencia reciente.
    const daniel = named("Daniel").client;
    db().sessions.filter((s) => s.clientId === daniel.id && s.attendance === "asistio").slice(0, 2).forEach((s) => (s.attendance = "sin_marcar"));
    svc.setDemoTime("09:00");
    svc.markAttendance(T, svc.listTodayAgenda(T)[1].session.id, "asistio");
    const sug = svc.listMessageSuggestions(T).find((x) => x.clientId === daniel.id)!;
    expect(sug.reason).toBe("Completó 6 de 12 sesiones");
    expect(sug.text).toBe("¡Ya pasaste la mitad del paquete, Daniel! Estoy muy orgulloso de vos, seguí así.");
  });

  it("felicitación cada 3 sesiones y el recordatorio desaparece si ya volvió", () => {
    svc.setDemoTime("10:00");
    const agenda = svc.listTodayAgenda(T);
    svc.markAttendance(T, agenda[2].session.id, "asistio"); // Mariana: 3 asistidas
    const s = svc.listMessageSuggestions(T).filter((x) => x.clientId === named("Mariana").client.id);
    expect(s.map((x) => x.reason)).toEqual(["Completó 3 de 8 sesiones"]);
    expect(s[0].kind).toBe("felicitacion");
  });

  it("sin hito no hay felicitación (Valeria con 5 de 8)", () => {
    expect(svc.listMessageSuggestions(T).some((x) => x.clientId === named("Valeria").client.id)).toBe(false);
  });

  it("'Otro mensaje' rota las plantillas del mismo tipo y vuelve al principio", () => {
    const first = svc.listMessageSuggestions(T).find((x) => x.clientName.startsWith("Mariana"))!;
    const seen = [first.templateId];
    let current = first;
    for (let i = 0; i < 6; i++) {
      current = svc.nextSuggestionText(T, first.id);
      expect(current.id).toBe(first.id);
      expect(current.kind).toBe("recordatorio");
      expect(current.text).toContain("Mariana");
      expect(current.text).not.toContain("{nombre}");
      seen.push(current.templateId);
    }
    expect(seen[1]).not.toBe(seen[0]);
    expect(new Set(seen).size).toBe(seen.length - 2); // da la vuelta y repite
    expect(svc.listMessageSuggestions(T).find((x) => x.id === first.id)!.templateId).toBe(current.templateId);
    // La plantilla de "ayer" solo sirve para faltas de ayer; con 'Faltó el sábado' no aparece.
    const eligible = bankTemplates("recordatorio").filter((t) => !t.fit);
    expect(eligible.length).toBeGreaterThanOrEqual(3);
  });

  it("'Otro mensaje' de una felicitación por completar nunca muestra la de la mitad", () => {
    const lucia = svc.listMessageSuggestions(T).find((x) => x.clientName.startsWith("Lucía"))!;
    const texts = new Set([lucia.text]);
    for (let i = 0; i < 10; i++) texts.add(svc.nextSuggestionText(T, lucia.id).text);
    expect([...texts].some((t) => t.includes("mitad"))).toBe(false);
    expect(texts.size).toBeGreaterThanOrEqual(6);
  });

  it("enviar guarda el mensaje; enviar dos veces da Error; el cliente lo ve en su Inicio", () => {
    const sug = svc.listMessageSuggestions(T).find((x) => x.clientName.startsWith("Mariana"))!;
    const sent = svc.sendSuggestion(T, sug.id);
    expect(sent).toMatchObject({ clientId: named("Mariana").client.id, kind: "recordatorio", text: sug.text, suggestionId: sug.id, liked: false });
    expect(svc.listMessageSuggestions(T).find((x) => x.id === sug.id)!.sent).toMatchObject({ id: sent.id });
    expect(() => svc.sendSuggestion(T, sug.id)).toThrow(/Ya le enviaste/);
    expect(() => svc.nextSuggestionText(T, sug.id)).toThrow();
    expect(svc.getClientHome(tokenOf("Mariana"))!.latestMessage).toMatchObject({ id: sent.id, text: sug.text });
  });

  it("enviar una sugerencia inexistente o de otro coach da Error", () => {
    expect(() => svc.sendSuggestion(T, "nada:nada")).toThrow();
    expect(() => svc.sendSuggestion(FAKE, svc.listMessageSuggestions(T)[0].id)).toThrow();
    expect(() => svc.nextSuggestionText(T, "nada:nada")).toThrow();
  });

  it("el corazón del cliente alterna y solo vale para sus mensajes", () => {
    const home = svc.getClientHome(tokenOf("Valeria"))!;
    const id = home.latestMessage!.id;
    svc.toggleMessageLike(tokenOf("Valeria"), id);
    expect(svc.getClientHome(tokenOf("Valeria"))!.latestMessage!.liked).toBe(true);
    svc.toggleMessageLike(tokenOf("Valeria"), id);
    expect(svc.getClientHome(tokenOf("Valeria"))!.latestMessage!.liked).toBe(false);
    expect(() => svc.toggleMessageLike(tokenOf("Daniel"), id)).toThrow();
  });

  it("mensajes propios: solo con PRO, 5–200 caracteres, y entran a la rotación", () => {
    expect(() => svc.addMessageTemplate(T, "felicitacion", "Muy bien, {nombre}")).toThrow("Los mensajes propios son de Flexivo PRO.");
    svc.updateTrainerSettings(T, { proTrial: true });
    expect(() => svc.addMessageTemplate(T, "felicitacion", "hey")).toThrow(/5 y 200/);
    expect(() => svc.addMessageTemplate(T, "felicitacion", "x".repeat(201))).toThrow(/5 y 200/);
    const mine = svc.addMessageTemplate(T, "recordatorio", "  {nombre}, ¡te guardo el espacio de siempre!  ");
    expect(mine).toMatchObject({ trainerId: T, kind: "recordatorio", text: "{nombre}, ¡te guardo el espacio de siempre!" });
    expect(svc.listMessageTemplates(T, "recordatorio").map((t) => t.id)).toContain(mine.id);
    expect(svc.listMessageTemplates(T, "felicitacion").map((t) => t.id)).not.toContain(mine.id);
    const sug = svc.listMessageSuggestions(T).find((x) => x.clientName.startsWith("Mariana"))!;
    const texts = new Set<string>();
    for (let i = 0; i < 8; i++) texts.add(svc.nextSuggestionText(T, sug.id).text);
    expect(texts.has("Mariana, ¡te guardo el espacio de siempre!")).toBe(true);
    expect(svc.listMessageTemplates(FAKE)).toEqual([]);
  });
});

describe("notificaciones del coach", () => {
  it("la semilla muestra asistencia, pago recibido, deuda y por terminar", () => {
    const n = svc.listNotifications(T);
    const byKind = (k: string) => n.filter((x) => x.kind === k);
    expect(byKind("asistencia").map((x) => x.kind === "asistencia" && x.clientName).sort()).toEqual(["Daniel Quesada", "Mariana Solís", "Valeria Mora"]);
    const pago = byKind("pago_recibido");
    expect(pago).toHaveLength(1);
    expect(pago[0]).toMatchObject({ clientName: "Andrea Jiménez", detail: "SINPE Móvil · paquete de 10 sesiones" });
    const deuda = byKind("deuda");
    expect(deuda).toHaveLength(1);
    expect(deuda[0]).toMatchObject({
      clientName: "Esteban Rojas",
      amountCRC: 45_000,
      detail: "Venció hace 2 días. Ya recibió los avisos de cobro.",
      whatsappText: null, // en Free no hay aviso automático por WhatsApp
    });
    const fin = byKind("por_terminar");
    expect(fin).toHaveLength(1);
    expect(fin[0]).toMatchObject({ clientName: "Carolina Araya", detail: "Le queda 1 de 8 sesiones. Avisale para que renueve." });
    const ats = n.map((x) => x.at);
    expect([...ats].sort().reverse()).toEqual(ats); // más nuevas primero
  });

  it("con el aviso por WhatsApp apagado no hay texto de WhatsApp", () => {
    svc.updateTrainerSettings(T, { whatsappOnOverdue: false });
    const deuda = svc.listNotifications(T).find((x) => x.kind === "deuda")!;
    expect(deuda.kind === "deuda" && deuda.whatsappText).toBeNull();
  });

  it("la pregunta de asistencia sale askAttendanceAfterMin minutos después de terminar", () => {
    svc.setDemoTime("07:09");
    const count = () => svc.listNotifications(T).filter((x) => x.kind === "asistencia").length;
    expect(count()).toBe(0);
    svc.setDemoTime("07:10");
    expect(count()).toBe(1);
    svc.setDemoTime("09:54");
    expect(count()).toBe(2);
    svc.updateTrainerSettings(T, { askAttendanceAfterMin: 30 });
    svc.setDemoTime("09:44");
    expect(count()).toBe(2); // Mariana termina 9:45 + 30 min
    svc.setDemoTime("10:14");
    expect(count()).toBe(2);
    svc.setDemoTime("10:15");
    expect(count()).toBe(3);
    // Al marcar, la notificación desaparece.
    svc.markAttendance(T, svc.listTodayAgenda(T)[0].session.id, "asistio");
    expect(count()).toBe(2);
  });

  it("los pagos recibidos duran 7 días", () => {
    expect(svc.listNotifications(T).some((x) => x.kind === "pago_recibido")).toBe(true);
    svc.advanceDemoClock(2);
    expect(svc.listNotifications(T).some((x) => x.kind === "pago_recibido")).toBe(false); // Andrea pagó hace 6 días + 2
    const pay = svc.listAwaitingSinpe(T)[0].payment;
    svc.confirmSinpe(T, pay.id);
    expect(svc.listNotifications(T).filter((x) => x.kind === "pago_recibido")).toHaveLength(1);
  });

  it("al renovar desaparecen la deuda y el aviso de por terminar", async () => {
    await svc.buyPackage(tokenOf("Esteban"), "offer_8", "card");
    await svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", "CARO123456");
    expect(svc.listNotifications(T).some((x) => x.kind === "deuda")).toBe(false);
    expect(svc.listNotifications(T).some((x) => x.kind === "por_terminar")).toBe(false);
    expect(svc.listNotifications(T).some((x) => x.kind === "pago_recibido" && x.clientName === "Esteban Rojas" && x.detail === "Tarjeta · paquete de 8 sesiones")).toBe(true);
  });

  it("pasar el tiempo hace aparecer nuevas deudas", () => {
    svc.advanceDemoClock(2);
    const names = svc.listNotifications(T).filter((x) => x.kind === "deuda").map((x) => x.kind === "deuda" && x.clientName);
    expect(names).toEqual(expect.arrayContaining(["Esteban Rojas", "Carolina Araya"]));
  });
});

describe("ajustes y paquetes del coach", () => {
  it("updateTrainerSettings valida y devuelve los ajustes nuevos", () => {
    expect(svc.getTrainerSettings(T)).toMatchObject({
      askAttendanceAfterMin: 10,
      deductOnNoShow: true,
      whatsappOnOverdue: true,
      proTrial: false,
      freeSlotTimes: ["06:00", "07:30", "09:00", "10:30", "16:00", "17:30"],
      workDays: [1, 2, 3, 4, 5, 6],
      sessionMinutes: 60,
    });
    expect(svc.updateTrainerSettings(T, { askAttendanceAfterMin: 0, proTrial: true }).proTrial).toBe(true);
    expect(() => svc.updateTrainerSettings(T, { askAttendanceAfterMin: 121 })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { askAttendanceAfterMin: -1 })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { askAttendanceAfterMin: 1.5 })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { freeSlotTimes: ["6am"] })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { workDays: [1, 1] })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { workDays: [7 as never] })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { sessionMinutes: 5 })).toThrow();
    expect(() => svc.updateTrainerSettings(T, { whatsappOnOverdue: "si" as never })).toThrow();
    expect(svc.getTrainerSettings(T).askAttendanceAfterMin).toBe(0);
  });

  it("cambiar los horarios cambia los espacios libres", () => {
    svc.updateTrainerSettings(T, { freeSlotTimes: ["18:00"], workDays: [2] });
    const slots = svc.listFreeSlots(tokenOf("Valeria"), "2026-12-21", 7);
    expect(slots.map((s) => [s.date, s.start])).toEqual([["2026-12-22", "18:00"]]);
  });

  it("updatePackageOffer valida cada campo", () => {
    expect(svc.updatePackageOffer(T, "offer_8", { priceCRC: 50_000, weeks: 5 })).toMatchObject({ priceCRC: 50_000, weeks: 5, sessions: 8 });
    expect(svc.updatePackageOffer(T, "offer_8", { perWeek: null }).perWeek).toBeNull();
    expect(() => svc.updatePackageOffer(T, "offer_8", { sessions: 0 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { sessions: 51 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { perWeek: 8 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { perWeek: 0 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { weeks: 27 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { priceCRC: 999 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { priceCRC: 2_000_001 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "offer_8", { priceCRC: 1000.5 })).toThrow();
    expect(() => svc.updatePackageOffer(T, "nada", { priceCRC: 10_000 })).toThrow();
    expect(() => svc.updatePackageOffer(FAKE, "offer_8", { priceCRC: 10_000 })).toThrow();
  });

  it("si el coach cambia el precio, los paquetes ya comprados no cambian (son una copia)", () => {
    svc.updatePackageOffer(T, "offer_8", { priceCRC: 99_000 });
    expect(named("Valeria").pkg!.priceCRC).toBe(45_000);
  });

  it("comprar usa el precio y la vigencia nuevos de la oferta", async () => {
    svc.updatePackageOffer(T, "offer_8", { priceCRC: 50_000, weeks: 2 });
    const p = await svc.buyPackage(tokenOf("Esteban"), "offer_8", "card");
    expect(p.amountCRC).toBe(50_000);
    expect(statusOf("Esteban").pkg!.expiresOn).toBe("2027-01-03");
  });
});

describe("aislamiento por trainerId (simula RLS)", () => {
  it("un coach con id falso no ve nada", () => {
    const valeria = named("Valeria").client;
    expect(svc.getTrainer(FAKE)).toBeNull();
    expect(svc.listClients(FAKE)).toEqual([]);
    expect(svc.countClients(FAKE)).toEqual({ todos: 0, al_dia: 0, pendiente: 0, vencido: 0 });
    expect(svc.getClientSummary(FAKE, valeria.id)).toBeNull();
    expect(svc.listPayments(FAKE)).toEqual([]);
    expect(svc.listAwaitingSinpe(FAKE)).toEqual([]);
    expect(svc.listTodayAgenda(FAKE)).toEqual([]);
    expect(svc.listMessageSuggestions(FAKE)).toEqual([]);
    expect(svc.listNotifications(FAKE)).toEqual([]);
    expect(svc.listPackageOffers(FAKE)).toEqual([]);
    expect(svc.listFavorites(FAKE)).toEqual([]);
    expect(svc.getFavorite(FAKE, "fav_superior_a")).toBeNull();
    expect(svc.listClientRoutines(FAKE, valeria.id)).toEqual([]);
    expect(svc.listExerciseLibrary(FAKE)).toEqual([]);
    expect(svc.getLibraryExercise(FAKE, "Pushups")).toBeNull();
    expect(svc.listEquipmentOptions(FAKE)).toEqual([]);
    expect(svc.countLibrary(FAKE)).toBe(0);
    expect(svc.monthTotal(FAKE, "2026-12")).toBe(0);
    expect(svc.monthlyReportCsv(FAKE, "2026-12").trim().split("\r\n")).toHaveLength(1);
    expect(() => svc.getDashboard(FAKE)).toThrow();
    expect(() => svc.getTrainerSettings(FAKE)).toThrow();
    expect(() => svc.markAttendance(FAKE, svc.listTodayAgenda(T)[0].session.id, "asistio")).toThrow();
    expect(() => svc.assignRoutine(FAKE, valeria.id, routineInput())).toThrow();
    expect(() => svc.createFavorite(FAKE, routineInput())).toThrow();
    expect(() => svc.createExercise(FAKE, { nameEs: "Prueba", muscle: "Pecho", equipment: "Barra", instructions: ["x"], youtubeUrl: null })).toThrow();
    expect(() => svc.setExerciseVideo(FAKE, "Pushups", "https://youtu.be/dQw4w9WgXcQ")).toThrow();
  });

  it("los datos de un cliente solo se ven con su token", () => {
    expect(svc.getClientHome("token-malo")).toBeNull();
    expect(svc.getClientHome("")).toBeNull();
    expect(svc.getClientPackage("token-malo")).toBeNull();
    expect(() => svc.listMyRoutines("token-malo")).toThrow();
    expect(() => svc.listMeasureSeries("token-malo")).toThrow();
    expect(() => svc.updateClientSettings("token-malo", {})).toThrow();
    expect(() => svc.setClientGoal("token-malo", "Tonificar")).toThrow();
    // Las medidas y rutinas de otro cliente no se mezclan.
    expect(svc.listMeasureSeries(tokenOf("Daniel"))[0].points[0].value).not.toBe(78.9);
    expect(svc.listMyRoutines(tokenOf("Daniel")).every((r) => r.clientId === named("Daniel").client.id)).toBe(true);
  });
});

describe("rutinas, favoritas y biblioteca", () => {
  const valeria = () => named("Valeria").client;

  it("assignRoutine guarda los ejercicios y los resuelve al leer", () => {
    const r = svc.assignRoutine(T, valeria().id, routineInput());
    expect(r).toMatchObject({ name: "Rutina de prueba", weekdays: [2], clientId: valeria().id, fromFavoriteId: null });
    expect(r.exercises[0]).toMatchObject({ exerciseId: "Pushups", name: "Flexiones de pecho", muscle: "Pecho", equipment: "Peso corporal", sets: 3, reps: "10", restSec: 60, note: null });
    expect(r.exercises[0].instructions.length).toBeGreaterThan(0);
    expect(r.exercises[1].note).toBe("Core firme"); // se recorta
    expect(svc.listClientRoutines(T, valeria().id)[0].id).toBe(r.id); // las nuevas primero
    expect(svc.listMyRoutines(tokenOf("Valeria")).map((x) => x.name)).toContain("Rutina de prueba");
    expect(svc.getRoutineInput(T, r.id)).toEqual({ name: "Rutina de prueba", weekdays: [2], exercises: [ex("Pushups"), ex("Plank", 3, "45 s", 30, "Core firme")] });
  });

  it("validaciones de rutina", () => {
    const v = (over: Partial<RoutineInput>) => () => svc.assignRoutine(T, valeria().id, routineInput(over));
    expect(v({ name: "  " })).toThrow(/nombre/);
    expect(v({ name: "x".repeat(61) })).toThrow(/nombre/);
    expect(v({ exercises: [] })).toThrow(/al menos un ejercicio/);
    expect(v({ exercises: Array.from({ length: 21 }, () => ex("Pushups")) })).toThrow(/20/);
    expect(v({ exercises: [ex("Pushups"), ex("no_existe")] })).toThrow(/no existe/);
    expect(v({ exercises: [ex("Pushups", 0)] })).toThrow(/series/);
    expect(v({ exercises: [ex("Pushups", 11)] })).toThrow(/series/);
    expect(v({ exercises: [ex("Pushups", 3, "")] })).toThrow(/repeticiones/);
    expect(v({ exercises: [ex("Pushups", 3, "1234567890123")] })).toThrow(/repeticiones/);
    expect(v({ exercises: [ex("Pushups", 3, "10", -1)] })).toThrow(/descanso/);
    expect(v({ exercises: [ex("Pushups", 3, "10", 601)] })).toThrow(/descanso/);
    expect(v({ weekdays: [1, 1] })).toThrow(/días/);
    expect(() => svc.assignRoutine(T, "client_nada", routineInput())).toThrow(/no encontrado/);
    expect(v({ exercises: [ex("Pushups", 10, "AMRAP", 0), ex("Plank", 1, "123456789012", 600)] })).not.toThrow();
  });

  it("updateRoutine, getRoutineInput, deleteRoutine e isRoutineFavorite", () => {
    const r = svc.assignRoutine(T, valeria().id, routineInput());
    expect(svc.isRoutineFavorite(T, r.id)).toBe(false);
    const updated = svc.updateRoutine(T, r.id, routineInput({ name: "Tren inferior", weekdays: [3] }));
    expect(updated).toMatchObject({ id: r.id, name: "Tren inferior", weekdays: [3] });
    expect(svc.isRoutineFavorite(T, r.id)).toBe(true); // ya hay una favorita con ese nombre
    expect(() => svc.updateRoutine(T, "rut_nada", routineInput())).toThrow();
    expect(() => svc.updateRoutine(T, r.id, routineInput({ exercises: [] }))).toThrow();
    svc.deleteRoutine(T, r.id);
    expect(svc.getRoutineInput(T, r.id)).toBeNull();
    expect(() => svc.deleteRoutine(T, r.id)).toThrow();
    expect(svc.isRoutineFavorite(T, r.id)).toBe(false);
  });

  it("asignar con favorite:true la guarda como favorita (o actualiza la del mismo nombre)", () => {
    svc.assignRoutine(T, valeria().id, routineInput({ name: "Mi favorita nueva" }), { favorite: true });
    const fav = svc.listFavorites(T).find((f) => f.name === "Mi favorita nueva")!;
    expect(fav.exercises).toHaveLength(2);
    expect(svc.listFavorites(T)).toHaveLength(5);
    svc.assignRoutine(T, valeria().id, routineInput({ name: "mi favorita NUEVA", exercises: [ex("Plank")] }), { favorite: true });
    expect(svc.listFavorites(T)).toHaveLength(5); // actualiza, no duplica
    expect(svc.getFavorite(T, fav.id)!.exercises).toHaveLength(1);
  });

  it("favoritas: límite de 5 sin PRO, sin límite con PRO", () => {
    expect(svc.listFavorites(T)).toHaveLength(4);
    svc.createFavorite(T, routineInput({ name: "F5" }));
    expect(svc.listFavorites(T)).toHaveLength(FREE_FAVORITES_LIMIT);
    expect(() => svc.createFavorite(T, routineInput({ name: "F6" }))).toThrow(/PRO/);
    expect(() => svc.assignRoutine(T, valeria().id, routineInput({ name: "F7" }), { favorite: true })).toThrow(/PRO/);
    expect(svc.listClientRoutines(T, valeria().id).some((r) => r.name === "F7")).toBe(false); // no se asigna a medias
    svc.updateTrainerSettings(T, { proTrial: true });
    svc.createFavorite(T, routineInput({ name: "F6" }));
    expect(svc.listFavorites(T)).toHaveLength(6);
  });

  it("asignar una favorita copia la rutina al cliente", () => {
    const fav = svc.listFavorites(T).find((f) => f.name === "Glúteos y core")!;
    const r = svc.assignFavorite(T, fav.id, named("Daniel").client.id);
    expect(r).toMatchObject({ name: "Glúteos y core", fromFavoriteId: fav.id, clientId: named("Daniel").client.id });
    expect(r.exercises.map((e) => e.exerciseId)).toEqual(fav.exercises.map((e) => e.exerciseId));
    // Es una copia: editar la favorita no cambia la rutina ya asignada.
    svc.updateFavorite(T, fav.id, routineInput({ name: "Glúteos y core v2", exercises: [ex("Plank")] }));
    expect(svc.getRoutineInput(T, r.id)!.exercises).toHaveLength(fav.exercises.length);
    expect(svc.getFavorite(T, fav.id)).toMatchObject({ name: "Glúteos y core v2" });
    expect(() => svc.assignFavorite(T, "fav_nada", named("Daniel").client.id)).toThrow();
    expect(() => svc.assignFavorite(T, fav.id, "client_nada")).toThrow();
  });

  it("updateFavorite y deleteFavorite", () => {
    const fav = svc.createFavorite(T, routineInput({ name: "Temporal" }));
    expect(fav.durationMin).toBeGreaterThan(0);
    expect(svc.updateFavorite(T, fav.id, routineInput({ name: "Temporal 2" })).name).toBe("Temporal 2");
    svc.deleteFavorite(T, fav.id);
    expect(svc.getFavorite(T, fav.id)).toBeNull();
    expect(() => svc.deleteFavorite(T, fav.id)).toThrow();
    expect(() => svc.updateFavorite(T, "fav_nada", routineInput())).toThrow();
  });

  it("borrar una rutina suelta la sesión que la usaba", () => {
    const rid = svc.listTodayAgenda(T)[0].session.routineId!;
    svc.deleteRoutine(T, rid);
    expect(svc.listTodayAgenda(T)[0]).toMatchObject({ routineName: null });
  });

  it("filtros de la biblioteca: texto sin acentos, músculo y equipo", () => {
    expect(svc.listExerciseLibrary(T)).toHaveLength(107);
    expect(svc.listExerciseLibrary(T, { query: "SENTADILLA" }).length).toBeGreaterThan(2);
    expect(svc.listExerciseLibrary(T, { query: "abdominal" }).length).toBeGreaterThan(0);
    expect(svc.listExerciseLibrary(T, { query: "squat" }).length).toBeGreaterThan(2); // también por nombre en inglés
    const chest = svc.listExerciseLibrary(T, { muscle: "Pecho" });
    expect(chest.length).toBeGreaterThan(3);
    expect(chest.every((e) => e.muscle === "Pecho")).toBe(true);
    const bars = svc.listExerciseLibrary(T, { equipment: "Barra", muscle: "Hombros" });
    expect(bars.every((e) => e.equipment === "Barra" && e.muscle === "Hombros")).toBe(true);
    const names = svc.listExerciseLibrary(T).map((e) => e.nameEs);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "es")));
    expect(svc.listEquipmentOptions(T)).toEqual(expect.arrayContaining(["Barra", "Mancuernas", "Peso corporal"]));
    expect(svc.getLibraryExercise(T, "Pushups")).toMatchObject({ nameEs: "Flexiones de pecho", source: "biblioteca" });
    expect(svc.getLibraryExercise(T, "no_existe")).toBeNull();
  });

  it("crear un ejercicio propio: id custom_, source coach, entra a filtros y a rutinas", () => {
    svc.setPro(T, true);
    const e = svc.createExercise(T, { nameEs: "  Remo con banda  ", muscle: "Espalda", equipment: "Banda elástica", instructions: ["Agarrá la banda.", "  ", "Jalá hacia el pecho."], youtubeUrl: null });
    expect(e.id).toMatch(/^custom_/);
    expect(e).toMatchObject({ nameEs: "Remo con banda", source: "coach", muscle: "Espalda", equipment: "Banda elástica", video: null });
    expect(e.instructions).toEqual(["Agarrá la banda.", "Jalá hacia el pecho."]);
    expect(svc.countLibrary(T)).toBe(108);
    expect(svc.listExerciseLibrary(T, { query: "remo con banda" })).toHaveLength(1);
    expect(svc.listExerciseLibrary(T, { equipment: "Banda elástica" })).toHaveLength(1);
    expect(svc.listEquipmentOptions(T)).toContain("Banda elástica");
    expect(svc.getLibraryExercise(T, e.id)!.nameEs).toBe("Remo con banda");
    const r = svc.assignRoutine(T, valeria().id, routineInput({ exercises: [ex(e.id)] }));
    expect(r.exercises[0]).toMatchObject({ name: "Remo con banda", muscle: "Espalda", equipment: "Banda elástica" });
    expect(svc.listMyRoutines(tokenOf("Valeria")).find((x) => x.id === r.id)!.exercises[0].instructions).toHaveLength(2);
    expect(svc.createFavorite(T, routineInput({ name: "Con propio", exercises: [ex(e.id)] })).exercises[0].exerciseId).toBe(e.id);
  });

  it("crear ejercicio valida y acepta un link de YouTube", () => {
    svc.setPro(T, true);
    const base = { nameEs: "Prueba", muscle: "Pecho" as const, equipment: "Barra", instructions: ["Paso 1"], youtubeUrl: null };
    expect(() => svc.createExercise(T, { ...base, nameEs: "A" })).toThrow(/nombre/);
    expect(() => svc.createExercise(T, { ...base, nameEs: "x".repeat(61) })).toThrow(/nombre/);
    expect(() => svc.createExercise(T, { ...base, instructions: [" "] })).toThrow(/paso/);
    expect(() => svc.createExercise(T, { ...base, muscle: "Cabeza" as never })).toThrow(/músculo/);
    expect(() => svc.createExercise(T, { ...base, equipment: " " })).toThrow(/equipo/);
    expect(() => svc.createExercise(T, { ...base, youtubeUrl: "https://example.com/video" })).toThrow("Ese link no es de YouTube");
    expect(svc.countLibrary(T)).toBe(107);
    const withVideo = svc.createExercise(T, { ...base, youtubeUrl: "https://youtu.be/dQw4w9WgXcQ" });
    expect(withVideo.video).toEqual({ youtubeId: "dQw4w9WgXcQ", title: null, channel: "Agregado por el coach", source: "coach" });
    expect(MUSCLE_GROUPS).toContain(withVideo.muscle);
  });

  it("video del coach: se guarda, aplica a rutinas y clientes, y se quita para volver al precargado", () => {
    const pre = svc.getLibraryExercise(T, "Plank")!.video!;
    expect(pre.source).toBe("precargado");
    expect(() => svc.setExerciseVideo(T, "Plank", "https://vimeo.com/123")).toThrow("Ese link no es de YouTube");
    expect(() => svc.setExerciseVideo(T, "no_existe", "https://youtu.be/dQw4w9WgXcQ")).toThrow();
    const mine = svc.setExerciseVideo(T, "Plank", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(mine).toEqual({ youtubeId: "dQw4w9WgXcQ", title: null, channel: "Agregado por el coach", source: "coach" });
    expect(svc.getLibraryExercise(T, "Plank")!.video).toEqual(mine);
    svc.assignRoutine(T, valeria().id, routineInput());
    const plank = svc.listMyRoutines(tokenOf("Valeria")).flatMap((r) => r.exercises).find((e) => e.exerciseId === "Plank" && e.video?.source === "coach");
    expect(plank?.video?.youtubeId).toBe("dQw4w9WgXcQ");
    expect(svc.setExerciseVideo(T, "Plank", "")).toEqual(pre);
    expect(svc.getLibraryExercise(T, "Plank")!.video).toEqual(pre);
    expect(svc.setExerciseVideo(T, "Plank", "https://youtu.be/dQw4w9WgXcQ")).not.toBeNull();
    expect(svc.setExerciseVideo(T, "Plank", null)).toEqual(pre);
  });
});

describe("reporte CSV del mes", () => {
  it("lista los pagos cobrados del mes con la columna Tipo", async () => {
    await svc.buyExtraSession(tokenOf("Valeria"));
    const csv = svc.monthlyReportCsv(T, "2026-12");
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("Fecha,Cliente,Tipo,Monto (CRC),Método,Referencia,Comisión pasarela (CRC),Comisión plataforma (CRC),Neto (CRC)");
    expect(lines).toHaveLength(1 + svc.listPayments(T).filter((p) => p.status === "paid" && crDate(p.confirmedAt!).startsWith("2026-12")).length);
    const total = lines.slice(1).reduce((sum, l) => sum + Number(l.split(",")[3]), 0);
    expect(total).toBe(svc.monthTotal(T, "2026-12"));
    expect(lines.some((l) => l.includes("Sesión extra") && l.includes("Valeria Mora") && l.includes("Tarjeta"))).toBe(true);
    expect(lines.some((l) => l.includes(",Paquete,") && l.includes("SINPE Móvil"))).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("no incluye pagos por confirmar ni de otros meses y valida el mes", () => {
    const nov = svc.monthlyReportCsv(T, previousMonth("2026-12")).trim().split("\r\n");
    expect(nov.length - 1).toBe(svc.listPayments(T).filter((p) => p.status === "paid" && crDate(p.confirmedAt!).startsWith("2026-11")).length);
    expect(svc.monthlyReportCsv(T, "2020-01").trim().split("\r\n")).toHaveLength(1);
    expect(svc.monthlyReportCsv(T, "2026-12")).not.toContain("SINPE48213977"); // pendiente de confirmar
    for (const bad of ["2026-13", "diciembre", "2026-1", ""]) expect(() => svc.monthlyReportCsv(T, bad)).toThrow(/AAAA-MM/);
  });

  it("al confirmar un SINPE, entra al CSV", () => {
    const pay = svc.listAwaitingSinpe(T)[0].payment;
    expect(svc.monthlyReportCsv(T, "2026-12")).not.toContain(pay.reference);
    svc.confirmSinpe(T, pay.id);
    expect(svc.monthlyReportCsv(T, "2026-12")).toContain(pay.reference);
  });
});

describe("semilla relativa a la fecha del dispositivo", () => {
  it("cualquier día de la semana da los mismos estados y la agenda de hoy", () => {
    for (const iso of ["2026-12-22T15:00:00Z", "2026-12-26T15:00:00Z", "2026-12-27T15:00:00Z", "2027-01-31T15:00:00Z", "2027-03-02T15:00:00Z"]) {
      vi.setSystemTime(new Date(iso));
      svc.resetDemo();
      expect(svc.listClients(T).map((c) => `${c.client.name}:${c.status}:${c.statusDetail}`)).toEqual([
        "Andrea Jiménez:al_dia:Al día",
        "Daniel Quesada:al_dia:Al día",
        "Mariana Solís:al_dia:Al día",
        "Valeria Mora:al_dia:Al día",
        "Carolina Araya:pendiente:Vence mañana",
        "José Pablo Vargas:pendiente:SINPE por confirmar",
        "Lucía Campos:pendiente:SINPE por confirmar",
        "Esteban Rojas:vencido:Vencido hace 2 días",
      ]);
      expect(svc.listTodayAgenda(T).map((a) => a.session.start)).toEqual(["06:00", "07:30", "09:00", "17:30"]);
      expect(progressOf("Valeria")).toMatchObject({ attended: 5, total: 8, booked: 2, toBook: 1 });
      expect(progressOf("Mariana")).toMatchObject({ attended: 2, used: 2 });
      expect(svc.listMessageSuggestions(T).map((s) => s.clientName.split(" ")[0]).sort()).toEqual(["José", "Lucía", "Mariana"]);
      expect(svc.getDashboard(T).collectedCRC).toBe(svc.monthTotal(T, svc.today().slice(0, 7)));
      // Ningún espacio de la agenda choca con otro.
      const seen = new Set<string>();
      for (const s of db().sessions) {
        const key = `${s.date} ${s.start}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
      expect(addDays(svc.today(), 0)).toBe(svc.today());
    }
  });
});

describe("persistencia en localStorage (flexivo-demo-v7)", () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  }
  async function loadFresh(storage: ReturnType<typeof fakeStorage>) {
    vi.resetModules();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    return import("@/lib/services");
  }
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("guarda con la clave y versión nuevas y recarga el estado", async () => {
    const storage = fakeStorage();
    const first = await loadFresh(storage);
    first.advanceDemoClock(3);
    first.setDemoTime("07:10");
    const tokenDaniel = first.listClients(first.getDemoTrainerId()).find((c) => c.client.name.startsWith("Daniel"))!.client.accessToken;
    first.setActiveClientToken(tokenDaniel);
    const saved = JSON.parse(storage.data.get("flexivo-demo-v7")!);
    expect(saved.v).toBe(7);
    expect(Array.isArray(saved.state.processedEvents)).toBe(true);
    expect([...storage.data.keys()]).toEqual(["flexivo-demo-v7"]);

    const second = await loadFresh(storage);
    expect(second.today()).toBe("2026-12-24");
    expect(second.getDemoTime()).toBe("07:10");
    expect(second.getActiveClientToken()).toBe(tokenDaniel);
    second.resetDemo();
    expect(JSON.parse(storage.data.get("flexivo-demo-v7")!).state.clockOffsetDays).toBe(0);
  });

  it("los eventos de webhook ya procesados sobreviven a la recarga (idempotencia)", async () => {
    const storage = fakeStorage();
    const first = await loadFresh(storage);
    await first.buyPackage(first.listDemoClients().find((c) => c.name.startsWith("Esteban"))!.accessToken, "offer_8", "card");
    const saved = JSON.parse(storage.data.get("flexivo-demo-v7")!);
    expect(saved.state.processedEvents).toHaveLength(1);
    const second = await loadFresh(storage);
    expect(second.listPayments(second.getDemoTrainerId()).filter((p) => p.status === "paid" && p.method === "card" && p.createdAt >= NOW.toISOString())).toHaveLength(1);
  });

  it("ignora datos viejos (v4) o corruptos y vuelve a la semilla", async () => {
    const old = fakeStorage({ "paycoach-demo-v4": JSON.stringify({ v: 4, state: {} }) });
    const a = await loadFresh(old);
    expect(a.listClients(a.getDemoTrainerId())).toHaveLength(8);
    for (const raw of ["{no es json", JSON.stringify({ v: 6, state: {} }), JSON.stringify({ v: 7, state: { clients: [] } }), "null"]) {
      const b = await loadFresh(fakeStorage({ "flexivo-demo-v7": raw }));
      expect(b.listClients(b.getDemoTrainerId())).toHaveLength(8);
    }
  });
});
