import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/domain/logic";
import { ACCENT_PRESETS, FREE_CLIENT_LIMIT, FREE_FAVORITES_LIMIT, type NewPackageOfferInput, type RoutineInput } from "@/lib/domain/types";
import * as svc from "@/lib/services";
import { db } from "@/lib/store/store";

const T = "trainer_andres";
const FAKE = "trainer_falso";
/** Lunes 21/12/2026, 12:00 en Costa Rica. */
const NOW = new Date("2026-12-21T18:00:00Z");
const BENCH = "Barbell_Bench_Press_-_Medium_Grip";
const PULLDOWN = "Wide-Grip_Lat_Pulldown";

const named = (name: string) => svc.listClients(T).find((x) => x.client.name.startsWith(name))!;
const tokenOf = (name: string) => named(name).client.accessToken;
const idOf = (name: string) => named(name).client.id;
const homeOf = (name: string) => svc.getClientHome(tokenOf(name))!;
const toBook = (name: string) => svc.getClientSummary(T, idOf(name))!.progress!.toBook;
/** La sesión de un cliente en una fecha. */
const sessionOn = (name: string, date: string) => db().sessions.find((s) => s.clientId === idOf(name) && s.date === date)!;
const freeStarts = (date: string) => svc.listFreeSlots(tokenOf("Andrea"), date, 1).map((s) => s.start);
const newClient = (n: number) =>
  svc.createClient(T, { name: `Cliente ${n}`, whatsapp: `8700-${String(1000 + n)}`, goal: "Tonificar", offerId: "offer_8", method: "sinpe" });
const offerInput: NewPackageOfferInput = { sessions: 4, perWeek: 1, weeks: 4, priceCRC: 25_000 };
const routine = (name: string): RoutineInput => ({ name, weekdays: [2], exercises: [{ exerciseId: "Pushups", sets: 3, reps: "10", restSec: 60, note: null }] });
const debt = () => {
  const n = svc.listNotifications(T).find((x) => x.kind === "deuda");
  return n && n.kind === "deuda" ? n : null;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Free y PRO", () => {
  it("la demo arranca en Free; setPro alterna y resetDemo vuelve a Free", () => {
    expect(svc.isPro(T)).toBe(false);
    svc.setPro(T, true);
    expect(svc.isPro(T)).toBe(true);
    expect(svc.getTrainerSettings(T).proTrial).toBe(true);
    expect(svc.isPro(FAKE)).toBe(false);
    expect(() => svc.setPro(FAKE, true)).toThrow();
    expect(() => svc.setPro(T, "si" as never)).toThrow();
    svc.resetDemo();
    expect(svc.isPro(T)).toBe(false);
  });

  it("lista las 7 funciones PRO en el orden de la especificación", () => {
    const list = svc.listProFeatures();
    expect(list.map((f) => f.key)).toEqual([
      "clientes_ilimitados",
      "personalizacion",
      "rutinas_ilimitadas",
      "ejercicios_propios",
      "mensajes_propios",
      "whatsapp_automatico",
      "historial_pesos",
    ]);
    expect(list.every((f) => f.title.length > 0 && f.detail.length > 0)).toBe(true);
  });

  it(`clientes: hasta ${FREE_CLIENT_LIMIT} en Free, sin límite en PRO, y pasar a Free no borra`, () => {
    newClient(1);
    newClient(2);
    expect(svc.countClients(T).todos).toBe(FREE_CLIENT_LIMIT);
    expect(() => newClient(3)).toThrow("Con Flexivo Free podés tener hasta 10 clientes. Pasate a PRO para tener ilimitados.");
    svc.setPro(T, true);
    newClient(3);
    svc.setPro(T, false);
    expect(svc.countClients(T).todos).toBe(11);
    expect(() => newClient(4)).toThrow(/PRO/);
  });

  it(`planes: hasta ${FREE_FAVORITES_LIMIT} en Free; los ya creados se pueden editar al volver a Free`, () => {
    svc.setPro(T, true);
    svc.createFavorite(T, routine("P5"));
    const sixth = svc.createFavorite(T, routine("P6"));
    svc.setPro(T, false);
    expect(svc.listFavorites(T)).toHaveLength(6);
    expect(() => svc.createFavorite(T, routine("P7"))).toThrow("Con Flexivo Free podés tener hasta 5 planes.");
    expect(svc.updateFavorite(T, sixth.id, routine("P6 editado")).name).toBe("P6 editado");
  });

  it("ejercicios y mensajes propios solo en PRO", () => {
    const input = { nameEs: "Mío", muscle: "Pecho" as const, equipment: "Barra", instructions: ["Paso"], youtubeUrl: null };
    expect(() => svc.createExercise(T, input)).toThrow("Crear tus propios ejercicios es de Flexivo PRO.");
    expect(() => svc.addMessageTemplate(T, "felicitacion", "¡Muy bien, {nombre}!")).toThrow(/PRO/);
    svc.setPro(T, true);
    const exercise = svc.createExercise(T, input);
    svc.addMessageTemplate(T, "felicitacion", "¡Muy bien, {nombre}!");
    svc.setPro(T, false);
    expect(svc.getLibraryExercise(T, exercise.id)).not.toBeNull();
  });

  it("el aviso por WhatsApp de la deuda es PRO, en primera persona", () => {
    expect(svc.getTrainerSettings(T).whatsappOnOverdue).toBe(true);
    expect(debt()!.whatsappText).toBeNull();
    svc.setPro(T, true);
    expect(debt()!.whatsappText).toBe("Hola Esteban, soy Andrés. Tu paquete venció; podés renovarlo desde la app cuando querás.");
    svc.updateTrainerSettings(T, { whatsappOnOverdue: false });
    expect(debt()!.whatsappText).toBeNull();
  });
});

describe("personalización", () => {
  const defaults = { businessName: null, accent: "turquesa", welcome: null };

  it("por defecto y solo editable con PRO", () => {
    expect(svc.getBranding(T)).toEqual(defaults);
    expect(() => svc.updateBranding(T, { accent: "coral" })).toThrow("La personalización es de Flexivo PRO.");
    expect(() => svc.updateTrainerSettings(T, { branding: { ...defaults, accent: "coral" } })).toThrow("La personalización es de Flexivo PRO.");
    expect(svc.getBranding(T)).toEqual(defaults);
  });

  it("valida largos y color, y convierte vacío en null", () => {
    svc.setPro(T, true);
    expect(() => svc.updateBranding(T, { businessName: "A" })).toThrow(/2 y 30/);
    expect(() => svc.updateBranding(T, { businessName: "x".repeat(31) })).toThrow(/2 y 30/);
    expect(() => svc.updateBranding(T, { welcome: "x".repeat(81) })).toThrow(/80/);
    expect(() => svc.updateBranding(T, { accent: "rosado" as never })).toThrow(/colores/);
    expect(() => svc.updateBranding(T, { accent: "toString" as never })).toThrow(/colores/);
    for (const accent of Object.keys(ACCENT_PRESETS)) expect(() => svc.updateBranding(T, { accent: accent as never })).not.toThrow();
    expect(svc.updateBranding(T, { businessName: " Andrés Fit ", welcome: "x".repeat(80), accent: "coral" })).toEqual({
      businessName: "Andrés Fit",
      welcome: "x".repeat(80),
      accent: "coral",
    });
    expect(svc.updateBranding(T, { businessName: "  ", welcome: "" })).toEqual({ businessName: null, welcome: null, accent: "coral" });
  });

  it("el cliente ve la del coach con PRO y la de Flexivo sin PRO (sin borrar lo guardado)", () => {
    svc.setPro(T, true);
    svc.updateBranding(T, { businessName: "Andrés Fit", accent: "violeta", welcome: "¡Vamos con todo!" });
    const mine = { businessName: "Andrés Fit", accent: "violeta", welcome: "¡Vamos con todo!" };
    expect(svc.getBrandingForClient(tokenOf("Valeria"))).toEqual(mine);
    expect(homeOf("Valeria")).toMatchObject({ branding: mine, pro: true, coachName: "Andrés Mora" });
    svc.setPro(T, false);
    expect(svc.getBrandingForClient(tokenOf("Valeria"))).toEqual(defaults);
    expect(homeOf("Valeria")).toMatchObject({ branding: defaults, pro: false });
    expect(svc.getBranding(T)).toEqual(mine);
    expect(svc.getBrandingForClient("token-malo")).toBeNull();
  });
});

describe("paquetes: crear, borrar y sesión extra", () => {
  it("agrega con las mismas validaciones, hasta 8", async () => {
    const offer = svc.createPackageOffer(T, offerInput);
    expect(offer).toMatchObject({ ...offerInput, trainerId: T });
    expect(() => svc.createPackageOffer(T, { ...offerInput, sessions: 0 })).toThrow();
    expect(() => svc.createPackageOffer(T, { ...offerInput, perWeek: 8 })).toThrow();
    expect(() => svc.createPackageOffer(T, { ...offerInput, weeks: 27 })).toThrow();
    expect(() => svc.createPackageOffer(T, { ...offerInput, priceCRC: 999 })).toThrow();
    expect(() => svc.createPackageOffer(T, { sessions: 4 } as never)).toThrow();
    expect(() => svc.createPackageOffer(FAKE, offerInput)).toThrow();
    for (let i = 0; i < 4; i++) svc.createPackageOffer(T, offerInput);
    expect(svc.listPackageOffers(T)).toHaveLength(8);
    expect(() => svc.createPackageOffer(T, offerInput)).toThrow(/8/);
    const payment = await svc.buyPackage(tokenOf("Esteban"), offer.id, "card");
    expect(payment.amountCRC).toBe(25_000);
  });

  it("borra sin afectar lo comprado; la última no se puede", () => {
    svc.deletePackageOffer(T, "offer_8");
    expect(named("Valeria").pkg).toMatchObject({ sessions: 8, priceCRC: 45_000 });
    expect(() => svc.deletePackageOffer(T, "offer_8")).toThrow();
    expect(() => svc.deletePackageOffer(FAKE, "offer_12")).toThrow();
    svc.deletePackageOffer(T, "offer_12");
    expect(() => svc.deletePackageOffer(T, "offer_10")).toThrow(/al menos un paquete/);
    expect(svc.listPackageOffers(T).map((o) => o.id)).toEqual(["offer_10"]);
  });

  it("precio de la sesión extra: se valida y es el que se cobra", async () => {
    for (const bad of [999, 200_001, 1500.5]) expect(() => svc.setExtraSessionPrice(T, bad)).toThrow();
    expect(() => svc.setExtraSessionPrice(FAKE, 5_000)).toThrow();
    expect(svc.setExtraSessionPrice(T, 15_000)).toBe(15_000);
    expect(svc.getExtraSessionPrice(T)).toBe(15_000);
    expect(svc.getClientPackage(tokenOf("Valeria"))!.extraSessionPriceCRC).toBe(15_000);
    expect((await svc.buyExtraSession(tokenOf("Valeria"))).amountCRC).toBe(15_000);
  });
});

describe("agenda del coach", () => {
  it("listAgenda devuelve el rango ordenado, con marcadas y sin marcar", () => {
    const week = svc.listAgenda(T, "2026-12-20", 7);
    const keys = week.map((e) => `${e.session.date} ${e.session.start}`);
    expect(keys).toEqual([...keys].sort());
    expect(week.every((e) => e.session.date >= "2026-12-20" && e.session.date <= "2026-12-26")).toBe(true);
    expect(week.some((e) => e.session.attendance === "no_asistio")).toBe(true);
    expect(week.filter((e) => e.timing === "next")).toHaveLength(1);
    expect(svc.listAgenda(T, "2026-12-21", 1)).toHaveLength(4);
    expect(svc.listAgenda(FAKE, "2026-12-21", 1)).toEqual([]);
    for (const days of [0, 32, 1.5]) expect(() => svc.listAgenda(T, "2026-12-21", days)).toThrow();
    for (const from of ["21/12/2026", "2026-02-30"]) expect(() => svc.listAgenda(T, from, 1)).toThrow(/fecha/);
  });

  it("mover una sesión y los espacios libres respetan lo movido", () => {
    const session = sessionOn("Valeria", "2026-12-24");
    expect(freeStarts("2026-12-24")).not.toContain("06:00");
    const entry = svc.rescheduleSession(T, session.id, "2026-12-22", "08:00");
    expect(entry.session).toMatchObject({ id: session.id, date: "2026-12-22", start: "08:00" });
    expect(entry.end).toBe("09:00");
    expect(freeStarts("2026-12-24")).toContain("06:00");
    expect(freeStarts("2026-12-22")).toEqual(["06:00", "09:00", "16:00", "17:30"]); // 10:30 ya era de Andrea
    // Moverla dentro de su mismo rango no cruza consigo misma.
    expect(svc.rescheduleSession(T, session.id, "2026-12-22", "08:15").session.start).toBe("08:15");
  });

  it("mover valida hora, paso, pasado, cruce, vencimiento y marca", () => {
    const id = sessionOn("Valeria", "2026-12-24").id;
    const move = (date: string, start: string) => () => svc.rescheduleSession(T, id, date, start);
    expect(move("2026-12-22", "04:45")).toThrow(/5:00/);
    expect(move("2026-12-22", "21:15")).toThrow(/5:00/);
    expect(move("2026-12-22", "08:10")).toThrow(/15 minutos/);
    expect(move("2026-12-22", "8:00")).toThrow(/HH:MM/);
    expect(move("2026-13-01", "08:00")).toThrow(/fecha/);
    expect(move("2026-12-21", "11:00")).toThrow(/ya pasó/);
    expect(move("2026-12-23", "07:00")).toThrow(/se cruza con la sesión de Daniel/);
    expect(move("2026-12-31", "08:00")).toThrow(/vencimiento/);
    expect(sessionOn("Valeria", "2026-12-24").start).toBe("06:00");
    expect(move("2026-12-23", "06:30")).not.toThrow(); // termina justo cuando empieza la de Daniel
    expect(move("2026-12-22", "05:00")).not.toThrow();
    expect(move("2026-12-22", "21:00")).not.toThrow();
    expect(() => svc.rescheduleSession(FAKE, id, "2026-12-22", "08:00")).toThrow();
    expect(() => svc.rescheduleSession(T, "ses_nada", "2026-12-22", "08:00")).toThrow();
    const marked = sessionOn("Mariana", "2026-12-20").id;
    expect(() => svc.rescheduleSession(T, marked, "2026-12-22", "08:00")).toThrow(/asistencia marcada/);
  });

  it("cancelar no descuenta y devuelve la sesión por agendar; las marcadas no se cancelan", () => {
    expect(toBook("Valeria")).toBe(1);
    svc.cancelSession(T, sessionOn("Valeria", "2026-12-24").id);
    expect(toBook("Valeria")).toBe(2);
    expect(svc.getClientSummary(T, idOf("Valeria"))!.progress).toMatchObject({ used: 5, remaining: 3 });
    svc.cancelSession(T, sessionOn("Valeria", "2026-12-21").id); // ya pasó pero sin marcar
    expect(toBook("Valeria")).toBe(3);
    expect(() => svc.cancelSession(T, sessionOn("Mariana", "2026-12-20").id)).toThrow(/asistencia marcada/);
    expect(() => svc.cancelSession(FAKE, sessionOn("Mariana", "2026-12-21").id)).toThrow();
    expect(() => svc.cancelSession(T, "ses_nada")).toThrow();
  });

  it("agregar una sesión para un cliente", () => {
    const entry = svc.addSessionForClient(T, idOf("Valeria"), "2026-12-28", "11:15");
    expect(entry).toMatchObject({ clientName: "Valeria Mora", routineName: "Tren superior A" });
    expect(entry.session).toMatchObject({ durationMin: 60, attendance: "sin_marcar", packageId: named("Valeria").pkg!.id });
    expect(toBook("Valeria")).toBe(0);
    expect(freeStarts("2026-12-28")).not.toContain("10:30");
    expect(() => svc.addSessionForClient(T, idOf("Valeria"), "2026-12-28", "14:00")).toThrow(/agendadas todas/);
  });

  it("agregar valida sesiones disponibles, hora, cruce y vigencia", () => {
    expect(() => svc.addSessionForClient(T, idOf("Lucía"), "2026-12-22", "11:00")).toThrow(/todas las sesiones/);
    const carolina = idOf("Carolina");
    expect(() => svc.addSessionForClient(T, carolina, "2026-12-23", "11:00")).toThrow(/vencimiento/);
    expect(() => svc.addSessionForClient(T, carolina, "2026-12-21", "10:00")).toThrow(/ya pasó/);
    expect(() => svc.addSessionForClient(T, carolina, "2026-12-21", "17:00")).toThrow(/se cruza con la sesión de Esteban/);
    expect(() => svc.addSessionForClient(T, carolina, "2026-12-22", "11:05")).toThrow(/15 minutos/);
    expect(() => svc.addSessionForClient(FAKE, carolina, "2026-12-22", "11:00")).toThrow();
    db().packages.filter((p) => p.clientId === carolina).forEach((p) => (p.state = "pendiente_sinpe"));
    expect(() => svc.addSessionForClient(T, carolina, "2026-12-22", "11:00")).toThrow(/paquete pagado/);
  });
});

describe("ánimo de la mascota y próximo pago", () => {
  it("feliz, triste, celebrando y tranquilo", () => {
    expect(homeOf("Valeria").mood.kind).toBe("feliz");
    expect(homeOf("Mariana").mood.kind).toBe("triste");
    expect(homeOf("José Pablo").mood.kind).toBe("celebrando"); // completó su paquete
    const fresh = newClient(1);
    expect(svc.getClientHome(fresh.accessToken)!.mood.kind).toBe("tranquilo");
  });

  it("la asistencia que llega a la mitad o a un múltiplo de 3 celebra; una falta entristece", () => {
    svc.setDemoTime("12:00");
    const id = sessionOn("Valeria", "2026-12-21").id;
    svc.markAttendance(T, id, "asistio"); // 6 de 8
    expect(homeOf("Valeria").mood.kind).toBe("celebrando");
    svc.markAttendance(T, id, "no_asistio");
    expect(homeOf("Valeria").mood.kind).toBe("triste");
  });

  it("después de más de 7 días vuelve a tranquilo", () => {
    svc.advanceDemoClock(6); // 7 días desde la falta de Mariana
    expect(homeOf("Mariana").mood.kind).toBe("triste");
    svc.advanceDemoClock(1);
    expect(homeOf("Mariana").mood.kind).toBe("tranquilo");
  });

  it("el mensaje es estable en el día, cambia entre días y está en voseo", () => {
    const first = homeOf("Mariana").mood.message;
    svc.setDemoTime("20:00");
    expect(homeOf("Mariana").mood.message).toBe(first);
    svc.advanceDemoClock(1);
    expect(homeOf("Mariana").mood.message).not.toBe(first);
    expect(first.length).toBeLessThanOrEqual(80);
  });

  it("nextPaymentDate: vencimiento, hoy si está vencido y null sin paquete", () => {
    expect(homeOf("Valeria").nextPaymentDate).toBe(named("Valeria").pkg!.expiresOn);
    expect(homeOf("Valeria").nextPaymentDate).toBe("2026-12-30");
    expect(homeOf("Esteban").nextPaymentDate).toBe("2026-12-21");
    svc.advanceDemoClock(20);
    expect(homeOf("Valeria").nextPaymentDate).toBe(addDays("2026-12-21", 20));
    const andrea = idOf("Andrea");
    db().packages = db().packages.filter((p) => p.clientId !== andrea);
    expect(homeOf("Andrea").nextPaymentDate).toBeNull();
    expect(homeOf("Andrea").mood.kind).toBe("tranquilo");
  });
});

describe("mensajes en primera persona y voseo", () => {
  const forbidden = /(^|[^\p{L}])(tú|usted|vosotros|queréis)($|[^\p{L}])/iu;

  it("banco, mensajes de la semilla y sugerencias", () => {
    const texts = [
      ...svc.listMessageTemplates(T).map((t) => t.text),
      ...db().sentMessages.map((m) => m.text),
      ...svc.listMessageSuggestions(T).map((m) => m.text),
    ];
    for (const text of texts) expect(text).not.toMatch(forbidden);
    expect(svc.listMessageTemplates(T).map((t) => t.text)).toContain("Te extrañé ayer, {nombre}. ¿Agendamos otra sesión esta semana?");
  });
});

describe("pesos por ejercicio", () => {
  const valeria = () => tokenOf("Valeria");

  it("la semilla trae 3 de press de banca y 2 de jalón, en sesiones pasadas, visibles en Free", () => {
    const bench = svc.listExerciseWeights(valeria(), BENCH);
    expect(bench.map((l) => l.kg)).toEqual([27.5, 27.5, 25]);
    expect(svc.listExerciseWeights(valeria(), PULLDOWN)).toHaveLength(2);
    const attended = db().sessions.filter((s) => s.clientId === idOf("Valeria") && s.attendance === "asistio").map((s) => s.date);
    expect(bench.every((l) => attended.includes(l.date))).toBe(true);
    expect(svc.listExerciseWeights(tokenOf("Daniel"), BENCH)).toEqual([]);
    expect(() => svc.listExerciseWeights("token-malo", BENCH)).toThrow();
  });

  it("registrar es PRO y valida peso, repeticiones y ejercicio", () => {
    expect(() => svc.logExerciseWeight(valeria(), BENCH, 30, 8)).toThrow("Registrar pesos es de Flexivo PRO.");
    svc.setPro(T, true);
    for (const kg of [0, 0.4, 500.1, Number.NaN]) expect(() => svc.logExerciseWeight(valeria(), BENCH, kg, 8)).toThrow(/peso/);
    for (const reps of [0, 101, 2.5]) expect(() => svc.logExerciseWeight(valeria(), BENCH, 30, reps)).toThrow(/repeticiones/);
    expect(() => svc.logExerciseWeight(valeria(), "Plank", 30, 8)).toThrow(/rutinas/);
    expect(() => svc.logExerciseWeight("token-malo", BENCH, 30, 8)).toThrow();
    expect(svc.logExerciseWeight(valeria(), PULLDOWN, 0.5, null)).toMatchObject({ kg: 0.5, reps: null, date: "2026-12-21" });
    expect(svc.logExerciseWeight(valeria(), BENCH, 500, 100).kg).toBe(500);
  });

  it("un registro por ejercicio y día: el segundo reemplaza; 1 decimal; el más nuevo primero", () => {
    svc.setPro(T, true);
    const first = svc.logExerciseWeight(valeria(), BENCH, 28, 8);
    const second = svc.logExerciseWeight(valeria(), BENCH, 30.26, 6);
    expect(second).toMatchObject({ id: first.id, kg: 30.3, reps: 6 });
    expect(svc.listExerciseWeights(valeria(), BENCH).map((l) => l.kg)).toEqual([30.3, 27.5, 27.5, 25]);
    svc.advanceDemoClock(1);
    svc.logExerciseWeight(valeria(), BENCH, 32, null);
    expect(svc.listExerciseWeights(valeria(), BENCH)).toHaveLength(5);
    svc.setPro(T, false);
    expect(svc.listExerciseWeights(valeria(), BENCH)[0].kg).toBe(32);
  });

  it("solo se borran los propios", () => {
    const id = svc.listExerciseWeights(valeria(), BENCH)[0].id;
    expect(() => svc.deleteExerciseWeight(tokenOf("Daniel"), id)).toThrow();
    svc.deleteExerciseWeight(valeria(), id);
    expect(svc.listExerciseWeights(valeria(), BENCH)).toHaveLength(2);
    expect(() => svc.deleteExerciseWeight(valeria(), id)).toThrow();
  });
});
