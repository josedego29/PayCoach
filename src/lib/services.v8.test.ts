import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TECHNIQUES, type RoutineExerciseInput, type RoutineInput, type Technique } from "@/lib/domain/types";
import * as svc from "@/lib/services";
import { db } from "@/lib/store/store";

const T = "trainer_andres";
const FAKE = "trainer_falso";
/** Lunes 21/12/2026, 12:00 en Costa Rica. */
const NOW = new Date("2026-12-21T18:00:00Z");
const BENCH = "Barbell_Bench_Press_-_Medium_Grip";

const named = (name: string) => svc.listClients(T).find((x) => x.client.name.startsWith(name))!;
const tokenOf = (name: string) => named(name).client.accessToken;
const idOf = (name: string) => named(name).client.id;
const sessionOn = (name: string, date: string) => db().sessions.find((s) => s.clientId === idOf(name) && s.date === date)!;
const sug = () => svc.listMessageSuggestions(T).find((x) => x.clientName.startsWith("Mariana"))!;
const options = () => svc.listSuggestionOptions(T, sug().id);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("membresía", () => {
  it("arranca en prueba de 3 meses y la cuenta baja con el reloj", () => {
    expect(svc.getMembership(T)).toEqual({
      status: "prueba",
      trialStartedOn: "2026-12-21",
      trialEndsOn: "2027-03-21",
      trialDaysLeft: 90,
      priceUSD: 19.99,
      cardLast4: null,
      nextChargeOn: null,
      cancelAtPeriodEnd: false,
      history: [],
    });
    svc.advanceDemoClock(30);
    expect(svc.getMembership(T).trialDaysLeft).toBe(60);
    expect(() => svc.getMembership(FAKE)).toThrow();
  });

  it("sin tarjeta vence al terminar la prueba; guardar la tarjeta después no cobra solo", () => {
    svc.advanceDemoClock(90);
    expect(svc.getMembership(T)).toMatchObject({ status: "vencida", trialDaysLeft: 0, nextChargeOn: null, history: [] });
    expect(svc.setMembershipCard(T, "1234")).toMatchObject({ status: "vencida", cardLast4: "1234", nextChargeOn: null, history: [] });
    expect(svc.payMembershipNow(T)).toMatchObject({ status: "activa", nextChargeOn: "2027-04-21" });
    expect(svc.getMembership(T).history).toEqual([{ date: "2027-03-21", amountUSD: 19.99, status: "pagado" }]);
  });

  it("la tarjeta son exactamente 4 dígitos y es obligatoria para pagar", () => {
    for (const bad of ["123", "12345", "12a4", "", "4242424242424242"]) expect(() => svc.setMembershipCard(T, bad)).toThrow(/4 dígitos/);
    expect(() => svc.payMembershipNow(T)).toThrow(/tarjeta/);
    expect(() => svc.setMembershipCard(FAKE, "1234")).toThrow();
  });

  it("con tarjeta, al terminar la prueba cobra una sola vez y luego cada mes", () => {
    expect(svc.setMembershipCard(T, "4417")).toMatchObject({ status: "prueba", nextChargeOn: "2027-03-21" });
    svc.advanceDemoClock(90);
    const first = svc.getMembership(T);
    expect(first).toMatchObject({ status: "activa", nextChargeOn: "2027-04-21" });
    expect(first.history).toHaveLength(1);
    expect(svc.getMembership(T).history).toHaveLength(1);
    svc.advanceDemoClock(31);
    expect(svc.getMembership(T).history.map((h) => h.date)).toEqual(["2027-04-21", "2027-03-21"]);
  });

  it("pagar ahora termina la prueba hoy; no se paga dos veces", () => {
    svc.setMembershipCard(T, "4417");
    expect(svc.payMembershipNow(T)).toMatchObject({ status: "activa", trialEndsOn: "2026-12-21", trialDaysLeft: 0, nextChargeOn: "2027-01-21" });
    expect(() => svc.payMembershipNow(T)).toThrow(/ya está pagada/);
    expect(svc.getMembership(T).history).toHaveLength(1);
  });

  it("No renovar: sigue hasta el final del período y vence sin cobrar; se puede volver a renovar", () => {
    svc.setMembershipCard(T, "4417");
    expect(svc.setMembershipCancelAtPeriodEnd(T, true)).toMatchObject({ status: "prueba", cancelAtPeriodEnd: true, nextChargeOn: null });
    expect(svc.setMembershipCancelAtPeriodEnd(T, false).nextChargeOn).toBe("2027-03-21");
    svc.payMembershipNow(T);
    svc.setMembershipCancelAtPeriodEnd(T, true);
    expect(svc.getMembership(T)).toMatchObject({ status: "activa", nextChargeOn: null });
    svc.advanceDemoClock(31);
    expect(svc.getMembership(T)).toMatchObject({ status: "vencida" });
    expect(svc.getMembership(T).history).toHaveLength(1);
    expect(() => svc.setMembershipCancelAtPeriodEnd(T, "no" as never)).toThrow();
  });

  it("consultar no avisa a suscriptores (se puede leer al dibujar)", () => {
    svc.setMembershipCard(T, "4417");
    svc.advanceDemoClock(90);
    const version = svc.getStoreVersion();
    svc.getMembership(T);
    expect(svc.getStoreVersion()).toBe(version);
  });
});

describe("cobros por mes", () => {
  it("del más viejo al actual, con totales por método y tipo coherentes con monthTotal", async () => {
    await svc.buyExtraSession(tokenOf("Valeria"));
    const months = svc.listMonthCollections(T, 6);
    expect(months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    for (const m of months) {
      const payments = svc.listMonthPayments(T, m.month);
      expect(m.totalCRC).toBe(svc.monthTotal(T, m.month));
      expect(m.paymentsCount).toBe(payments.length);
      expect(m.byMethod.card + m.byMethod.sinpe).toBe(m.totalCRC);
      expect(m.byKind.paquete + m.byKind.sesion_extra).toBe(m.totalCRC);
    }
    expect(months[5].byKind.sesion_extra).toBe(12_000);
    expect(months[5].byMethod.card).toBeGreaterThan(0);
    expect(months[5].byMethod.sinpe).toBeGreaterThan(0);
    expect(svc.listMonthCollections(T, 1)).toHaveLength(1);
    expect(svc.listMonthCollections(T, 24)).toHaveLength(24);
    expect(svc.listMonthCollections(FAKE, 3)).toEqual([]);
    for (const bad of [0, 25, 1.5]) expect(() => svc.listMonthCollections(T, bad)).toThrow();
  });

  it("los pagos del mes van del más nuevo al más viejo, con nombre; el mes se valida", () => {
    const list = svc.listMonthPayments(T, "2026-12");
    const at = list.map((x) => x.payment.confirmedAt!);
    expect(at).toEqual([...at].sort().reverse());
    expect(list.every((x) => x.clientName.length > 0 && x.payment.status === "paid")).toBe(true);
    expect(() => svc.listMonthPayments(T, "2026-13")).toThrow(/AAAA-MM/);
    expect(svc.listMonthPayments(FAKE, "2026-12")).toEqual([]);
  });
});

describe("banco de mensajes", () => {
  it("lista las plantillas del tipo, marca la elegida y permite elegir otra", () => {
    const list = options();
    expect(list.map((o) => o.template.id).sort()).toEqual(svc.listMessageTemplates(T, "recordatorio").map((t) => t.id).sort());
    expect(list.filter((o) => o.selected).map((o) => o.template.id)).toEqual(["bank_rec_todo_bien"]);
    expect(list.every((o) => !o.hidden && !o.text.includes("{nombre}"))).toBe(true);
    expect(svc.chooseSuggestionTemplate(T, sug().id, "bank_rec_ritmo")).toMatchObject({ templateId: "bank_rec_ritmo" });
    expect(sug().text).toMatch(/^Mariana, no perdás el ritmo/);
    expect(() => svc.chooseSuggestionTemplate(T, sug().id, "bank_fel_mitad")).toThrow();
    expect(() => svc.chooseSuggestionTemplate(FAKE, sug().id, "bank_rec_ritmo")).toThrow();
  });

  it("ocultar: la sugerencia pasa a la siguiente, no se puede elegir y la rotación la salta", () => {
    svc.setTemplateHidden(T, "bank_rec_extranamos", true);
    expect(sug().templateId).toBe("bank_rec_todo_bien");
    expect(() => svc.chooseSuggestionTemplate(T, sug().id, "bank_rec_extranamos")).toThrow(/quitado/);
    expect(options().find((o) => o.template.id === "bank_rec_extranamos")!.hidden).toBe(true);
    svc.chooseSuggestionTemplate(T, sug().id, "bank_rec_ritmo");
    svc.setTemplateHidden(T, "bank_rec_ritmo", true);
    expect(sug().templateId).toBe("bank_rec_espacios");
    const seen = Array.from({ length: 10 }, () => svc.nextSuggestionText(T, sug().id).templateId);
    expect(seen).not.toContain("bank_rec_extranamos");
    expect(seen).not.toContain("bank_rec_ritmo");
    expect(new Set(seen).size).toBe(3);
    svc.setTemplateHidden(T, "bank_rec_ritmo", false);
    expect(svc.getTrainerSettings(T).hiddenTemplateIds).toEqual(["bank_rec_extranamos"]);
  });

  it("no se puede ocultar la última visible del tipo", () => {
    const ids = svc.listMessageTemplates(T, "recordatorio").map((t) => t.id);
    for (const id of ids.slice(0, -1)) svc.setTemplateHidden(T, id, true);
    const last = ids[ids.length - 1];
    expect(() => svc.setTemplateHidden(T, last, true)).toThrow(/al menos un mensaje/);
    expect(sug().templateId).toBe(last);
    expect(svc.nextSuggestionText(T, sug().id).templateId).toBe(last);
    expect(() => svc.updateTrainerSettings(T, { hiddenTemplateIds: ids })).toThrow(/al menos un mensaje/);
    expect(() => svc.setTemplateHidden(T, "nada", true)).toThrow();
    expect(() => svc.setTemplateHidden(FAKE, last, false)).toThrow();
  });

  it("un mensaje ya enviado conserva su texto y no se puede cambiar", () => {
    const sent = svc.sendSuggestion(T, sug().id);
    svc.setTemplateHidden(T, "bank_rec_extranamos", true);
    expect(sug().text).toBe(sent.text);
    expect(() => svc.chooseSuggestionTemplate(T, sug().id, "bank_rec_ritmo")).toThrow(/ya se envió/);
  });
});

describe("reagendar (cliente)", () => {
  const move = (date: string, start: string, from = "2026-12-24") => svc.rescheduleMySession(tokenOf("Valeria"), sessionOn("Valeria", from).id, date, start);
  const allowance = () => svc.getRescheduleAllowance(tokenOf("Valeria"))!;
  /** Segunda sesión futura de Valeria (agendar no cuenta como reagendar). */
  const bookSecond = () => svc.bookSession(tokenOf("Valeria"), "2026-12-28", "06:00");

  it("mueve la sesión a un espacio libre y cuenta un uso", () => {
    expect(allowance()).toEqual({ used: 0, limit: 2, remaining: 2, resetsOn: "2027-01-01", cutoffHours: 12 });
    const entry = move("2026-12-22", "16:00");
    expect(entry.session).toMatchObject({ date: "2026-12-22", start: "16:00", attendance: "sin_marcar" });
    expect(allowance()).toMatchObject({ used: 1, remaining: 1 });
    expect(svc.getClientHome(tokenOf("Valeria"))!.reschedule).toEqual(allowance());
    expect(svc.getRescheduleAllowance("token-malo")).toBeNull();
  });

  it("al llegar al límite explica por qué y cuándo se renueva; el mes siguiente vuelve", () => {
    bookSecond();
    move("2026-12-22", "16:00");
    move("2026-12-23", "16:00", "2026-12-28");
    expect(() => move("2026-12-29", "16:00", "2026-12-22")).toThrow(
      "Ya reagendaste 2 sesiones este mes, el máximo que permite Andrés. Se renueva el 1 de enero.",
    );
    svc.advanceDemoClock(11); // 1 de enero
    expect(allowance()).toEqual({ used: 0, limit: 2, remaining: 2, resetsOn: "2027-02-01", cutoffHours: 12 });
  });

  it("el coach cambia el límite (0–10)", () => {
    bookSecond();
    for (const bad of [-1, 11, 1.5]) expect(() => svc.setClientReschedulesPerMonth(T, bad)).toThrow(/0 a 10/);
    expect(() => svc.setClientReschedulesPerMonth(FAKE, 3)).toThrow();
    expect(svc.setClientReschedulesPerMonth(T, 0).clientReschedulesPerMonth).toBe(0);
    expect(() => move("2026-12-22", "16:00")).toThrow(/no permite reagendar/);
    svc.setClientReschedulesPerMonth(T, 1);
    move("2026-12-22", "16:00");
    expect(() => move("2026-12-23", "16:00", "2026-12-28")).toThrow(/Ya reagendaste 1 sesión este mes/);
  });

  it("rechaza espacio ocupado, pasado, fuera de vigencia, sesiones pasadas, marcadas o ajenas", () => {
    expect(() => move("2026-12-23", "07:30")).toThrow(/no está disponible/);
    expect(() => move("2026-12-27", "06:00")).toThrow(/no está disponible/);
    expect(() => move("2026-12-21", "10:30")).toThrow(/ya pasó/);
    expect(() => move("2026-12-31", "06:00")).toThrow(/vencimiento/);
    expect(() => move("2026-12-22", "16:00", "2026-12-21")).toThrow(/ya empezó/);
    expect(() => move("2026-12-22", "16:00", "2026-12-17")).toThrow(/asistencia marcada/);
    const other = sessionOn("Daniel", "2026-12-23").id;
    expect(() => svc.rescheduleMySession(tokenOf("Valeria"), other, "2026-12-22", "16:00")).toThrow(/No encontramos/);
    expect(allowance().used).toBe(0);
  });
});

describe("tipos de ejecución", () => {
  const ex = (over: Partial<RoutineExerciseInput> = {}): RoutineExerciseInput => ({ exerciseId: "Pushups", sets: 3, reps: "10", restSec: 60, note: null, ...over });
  const input = (exercises: RoutineExerciseInput[]): RoutineInput => ({ name: "Con tipos", weekdays: [2], exercises });

  it("guarda tipo y letra; sin tipo es serie; los que no agrupan quedan sin letra", () => {
    const r = svc.assignRoutine(T, idOf("Valeria"), input([ex(), ex({ technique: "biserie", group: "A" }), ex({ technique: "dropset", group: "B" })]));
    expect(r.exercises.map((e) => [e.technique, e.group])).toEqual([["serie", null], ["biserie", "A"], ["dropset", null]]);
    const fav = svc.createFavorite(T, input([ex({ technique: "circuito", group: "H" })]));
    expect(svc.getFavorite(T, fav.id)!.exercises[0]).toMatchObject({ technique: "circuito", group: "H" });
    for (const technique of Object.keys(TECHNIQUES) as Technique[]) {
      expect(() => svc.createFavorite(T, input([ex({ technique, group: "A" })]))).not.toThrow();
    }
  });

  it("la semilla trae una superserie y un dropset en las rutinas de Valeria", () => {
    const [upper, lower] = svc.listMyRoutines(tokenOf("Valeria"));
    expect(upper.exercises.map((e) => [e.technique, e.group])).toEqual([["serie", null], ["superserie", "A"], ["superserie", "A"]]);
    expect(lower.exercises.at(-1)).toMatchObject({ exerciseId: "Calf_Press", technique: "dropset", group: null });
  });

  it("los datos sin tipo se leen como serie", () => {
    for (const e of db().routines[0].exercises) {
      delete e.technique;
      delete e.group;
    }
    expect(svc.listClientRoutines(T, db().routines[0].clientId)[0].exercises[0]).toMatchObject({ technique: "serie", group: null });
  });

  it("rechaza tipos y letras inválidos", () => {
    const create = (over: Partial<RoutineExerciseInput>) => () => svc.createFavorite(T, input([ex(over)]));
    expect(create({ technique: "otra" as never })).toThrow(/tipo de ejecución/);
    expect(create({ technique: "toString" as never })).toThrow(/tipo de ejecución/);
    for (const group of [null, undefined, "", "I", "a", "AB"]) expect(create({ technique: "superserie", group })).toThrow(/letra/);
  });
});

describe("progreso del cliente", () => {
  it("ejercicios de sus rutinas, con registros primero, viejo a nuevo y mejor marca", () => {
    const progress = svc.getClientProgress(T, idOf("Valeria"));
    expect(progress).toHaveLength(8);
    expect(progress.slice(0, 3).every((p) => p.logs.length === 5 && p.best !== null)).toBe(true);
    expect(progress.slice(3).every((p) => p.logs.length === 0 && p.best === null)).toBe(true);
    const bench = progress.find((p) => p.exerciseId === BENCH)!;
    expect(bench.logs.map((l) => l.kg)).toEqual([22.5, 25, 25, 27.5, 27.5]);
    expect(bench.best).toEqual({ kg: 27.5, date: bench.logs[3].date });
    expect(bench).toMatchObject({ muscle: "Pecho" });
    expect(svc.getClientProgress(T, "client_nada")).toEqual([]);
    expect(svc.getClientProgress(FAKE, idOf("Valeria"))).toEqual([]);
  });
});

describe("logo del coach", () => {
  const logo = (bytes: number, type = "png") => `data:image/${type};base64,${Buffer.alloc(bytes, 1).toString("base64")}`;

  it("acepta png, jpeg y webp hasta 150 KB, lo ve el cliente y null lo quita", () => {
    for (const type of ["png", "jpeg", "webp"]) expect(svc.setCoachLogo(T, logo(100, type)).logoDataUrl).toBe(logo(100, type));
    svc.setCoachLogo(T, logo(150 * 1024));
    expect(svc.getBranding(T).logoDataUrl).toBe(logo(150 * 1024));
    expect(svc.getBrandingForClient(tokenOf("Valeria"))!.logoDataUrl).toBe(logo(150 * 1024));
    expect(svc.setCoachLogo(T, null).logoDataUrl).toBeNull();
  });

  it("rechaza otros tipos, contenido inválido y archivos grandes", () => {
    for (const bad of [logo(10, "gif"), logo(10, "svg+xml"), "https://x.com/a.png", "data:image/png;base64,", "data:image/png;base64,<svg>"]) {
      expect(() => svc.setCoachLogo(T, bad)).toThrow(/PNG, JPG o WebP/);
    }
    expect(() => svc.setCoachLogo(T, logo(150 * 1024 + 1))).toThrow(/150 KB/);
    expect(() => svc.updateBranding(T, { logoDataUrl: logo(10, "gif") })).toThrow();
    expect(() => svc.setCoachLogo(FAKE, null)).toThrow();
    expect(svc.getBranding(T).logoDataUrl).toBeNull();
  });
});
