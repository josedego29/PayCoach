import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  buildCsv,
  changePct,
  computeFees,
  computeProgress,
  crDate,
  crInstant,
  crMinutes,
  csvField,
  deductedFor,
  deductsOnNoShow,
  diffDays,
  evaluateStatus,
  expiryFor,
  firstName,
  formatTime12,
  hasStarted,
  isValidMonth,
  isValidTime,
  joinList,
  milestoneFor,
  missedReason,
  normalizeSinpePhone,
  normalizeSinpeReference,
  normalizeWhatsapp,
  overlaps,
  previousMonth,
  sessionEnd,
  timingsFor,
  weekdayOf,
} from "@/lib/domain/logic";
import type { Payment, Session } from "@/lib/domain/types";

describe("fechas en Costa Rica (UTC−6, sin horario de verano)", () => {
  it("crDate usa la zona America/Costa_Rica", () => {
    expect(crDate(new Date("2026-12-21T05:59:00Z"))).toBe("2026-12-20");
    expect(crDate(new Date("2026-12-21T06:00:00Z"))).toBe("2026-12-21");
    expect(crDate("2026-07-01T05:00:00Z")).toBe("2026-06-30");
  });

  it("crInstant y crMinutes son inversos", () => {
    const at = crInstant("2026-12-21", "07:10");
    expect(at.toISOString()).toBe("2026-12-21T13:10:00.000Z");
    expect(crMinutes(at)).toBe(7 * 60 + 10);
    expect(crDate(at)).toBe("2026-12-21");
  });

  it("addDays, addMonths (fin de mes), diffDays y weekdayOf", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-21", -5)).toBe("2026-07-21");
    expect(diffDays("2026-12-21", "2026-12-19")).toBe(2);
    expect(diffDays("2026-12-19", "2026-12-21")).toBe(-2);
    expect(weekdayOf("2026-12-21")).toBe(1); // lunes
    expect(weekdayOf("2026-12-20")).toBe(0); // domingo
  });

  it("meses y horas válidos", () => {
    expect(isValidMonth("2026-12")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("26-12")).toBe(false);
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(isValidTime("07:10")).toBe(true);
    expect(isValidTime("7:10")).toBe(false);
    expect(isValidTime("24:00")).toBe(false);
  });

  it("sessionEnd y formatTime12", () => {
    expect(sessionEnd("06:00", 60)).toBe("07:00");
    expect(sessionEnd("09:00", 45)).toBe("09:45");
    expect(sessionEnd("17:30", 60)).toBe("18:30");
    expect(formatTime12("06:00")).toBe("6:00 a. m.");
    expect(formatTime12("17:30")).toBe("5:30 p. m.");
    expect(formatTime12("12:05")).toBe("12:05 p. m.");
    expect(formatTime12("00:30")).toBe("12:30 a. m.");
  });

  it("joinList y firstName", () => {
    expect(joinList(["Lun"])).toBe("Lun");
    expect(joinList(["Lun", "Jue"])).toBe("Lun y Jue");
    expect(joinList(["Lun", "Mar", "Jue"])).toBe("Lun, Mar y Jue");
    expect(firstName("José Pablo Vargas")).toBe("José");
  });
});

describe("paquetes: progreso, vigencia y estado", () => {
  const ses = (attendance: Session["attendance"], deducted = false) => ({ attendance, deducted });

  it("computeProgress: usadas = asistidas + faltas que descuentan", () => {
    const p = computeProgress(
      { sessions: 8, extraSessions: 0 },
      [ses("asistio"), ses("asistio"), ses("no_asistio", true), ses("no_asistio", false), ses("sin_marcar"), ses("sin_marcar")],
    );
    expect(p).toEqual({ total: 8, attended: 2, used: 3, remaining: 5, booked: 2, toBook: 3, streak: 2 });
  });

  it("incluye extras y nunca es negativo", () => {
    const p = computeProgress({ sessions: 2, extraSessions: 1 }, [ses("asistio"), ses("asistio"), ses("asistio"), ses("asistio")]);
    expect(p.total).toBe(3);
    expect(p.remaining).toBe(0);
    expect(p.toBook).toBe(0);
  });

  it("expiryFor: inicio + semanas × 7 − 1", () => {
    expect(expiryFor("2026-12-01", 4)).toBe("2026-12-28");
    expect(expiryFor("2026-12-21", 8)).toBe("2027-02-14");
  });

  const today = "2026-12-21";
  const status = (expiresOn: string | null, remaining: number, awaitingSinpe = false) =>
    evaluateStatus({
      pkg: expiresOn ? { expiresOn } : null,
      progress: expiresOn ? { remaining } : null,
      awaitingSinpe,
      today,
    });

  it("al día", () => {
    expect(status("2026-12-31", 5)).toEqual({ status: "al_dia", detail: "Al día" });
    expect(status("2026-12-24", 2)).toEqual({ status: "al_dia", detail: "Al día" }); // vence en 3 > DUE_SOON_DAYS
  });

  it("pendiente: vence pronto", () => {
    expect(status("2026-12-22", 5)).toEqual({ status: "pendiente", detail: "Vence mañana" });
    expect(status("2026-12-23", 5)).toEqual({ status: "pendiente", detail: "Vence en 2 días" });
    expect(status("2026-12-21", 5)).toEqual({ status: "pendiente", detail: "Vence hoy" });
  });

  it("pendiente: le queda 1 sesión", () => {
    expect(status("2026-12-31", 1)).toEqual({ status: "pendiente", detail: "Le queda 1 sesión" });
  });

  it("la fecha de vencimiento gana sobre 'le queda 1'", () => {
    expect(status("2026-12-22", 1).detail).toBe("Vence mañana");
  });

  it("pendiente: SINPE por confirmar gana sobre todo", () => {
    expect(status("2026-12-10", 0, true)).toEqual({ status: "pendiente", detail: "SINPE por confirmar" });
    expect(evaluateStatus({ pkg: null, progress: null, awaitingSinpe: true, today }).detail).toBe("SINPE por confirmar");
  });

  it("vencido: venció, se terminó o no tiene paquete", () => {
    expect(status("2026-12-19", 3)).toEqual({ status: "vencido", detail: "Vencido hace 2 días" });
    expect(status("2026-12-20", 3)).toEqual({ status: "vencido", detail: "Vencido hace 1 día" });
    expect(status("2026-12-31", 0)).toEqual({ status: "vencido", detail: "Terminó su paquete" });
    expect(status(null, 0)).toEqual({ status: "vencido", detail: "Sin paquete" });
  });

  it("ajuste de descuento: el del cliente gana; si no tiene, el del coach", () => {
    expect(deductsOnNoShow(null, true)).toBe(true);
    expect(deductsOnNoShow(null, false)).toBe(false);
    expect(deductsOnNoShow(false, true)).toBe(false);
    expect(deductsOnNoShow(true, false)).toBe(true);
    expect(deductedFor("no_asistio", true)).toBe(true);
    expect(deductedFor("asistio", true)).toBe(false);
    expect(deductedFor("sin_marcar", true)).toBe(false);
  });
});

describe("mensajes: hitos y faltas", () => {
  it("felicitación a la mitad, a múltiplos de 3 y al completar", () => {
    expect(milestoneFor(4, 8)).toMatchObject({ kind: "felicitacion", context: "half", reason: "Completó 4 de 8 sesiones" });
    expect(milestoneFor(5, 10)?.context).toBe("half");
    expect(milestoneFor(6, 12)?.context).toBe("half"); // la mitad gana sobre el múltiplo de 3
    expect(milestoneFor(3, 8)?.context).toBe("multiple");
    expect(milestoneFor(9, 12)?.context).toBe("multiple");
    expect(milestoneFor(8, 8)).toMatchObject({ context: "complete", reason: "Completó 8 de 8 sesiones" });
    expect(milestoneFor(3, 3)?.context).toBe("complete");
  });

  it("sin hito en el resto de los casos", () => {
    for (const n of [0, 1, 2, 5, 7]) expect(milestoneFor(n, 8)).toBeNull();
    expect(milestoneFor(0, 0)).toBeNull();
  });

  it("recordatorio por falta: ayer, antes de ayer o hace más de 2 días", () => {
    const today = "2026-12-21";
    expect(missedReason("2026-12-20", today)).toEqual({ reason: "Faltó a su sesión de ayer", context: "ayer" });
    expect(missedReason("2026-12-19", today)).toEqual({ reason: "Faltó el sábado", context: "otro" });
    expect(missedReason("2026-12-21", today)?.reason).toBe("Faltó a su sesión de hoy");
    expect(missedReason("2026-12-18", today)).toBeNull();
    expect(missedReason("2026-12-22", today)).toBeNull();
  });
});

describe("agenda y horarios", () => {
  const s = (id: string, date: string, start: string, durationMin = 60) => ({ id, date, start, durationMin });

  it("hasStarted usa la hora de Costa Rica", () => {
    const sess = s("a", "2026-12-21", "07:30");
    expect(hasStarted(sess, crInstant("2026-12-21", "07:29"))).toBe(false);
    expect(hasStarted(sess, crInstant("2026-12-21", "07:30"))).toBe(true);
  });

  it("timingsFor: past, now, next y later", () => {
    const list = [s("1", "2026-12-21", "06:00"), s("2", "2026-12-21", "07:30"), s("3", "2026-12-21", "09:00", 45), s("4", "2026-12-21", "17:30"), s("5", "2026-12-22", "06:00")];
    const at = (t: string) => Object.fromEntries(timingsFor(list, crInstant("2026-12-21", t)));
    expect(at("05:00")).toEqual({ 1: "next", 2: "later", 3: "later", 4: "later", 5: "later" });
    expect(at("06:30")).toEqual({ 1: "now", 2: "next", 3: "later", 4: "later", 5: "later" });
    expect(at("07:00")).toEqual({ 1: "past", 2: "next", 3: "later", 4: "later", 5: "later" }); // el fin es exclusivo
    expect(at("10:00")).toEqual({ 1: "past", 2: "past", 3: "past", 4: "next", 5: "later" });
    expect(at("20:00")).toEqual({ 1: "past", 2: "past", 3: "past", 4: "past", 5: "next" });
  });

  it("overlaps detecta sesiones que se pisan", () => {
    expect(overlaps({ start: "09:00", durationMin: 45 }, { start: "09:30", durationMin: 60 })).toBe(true);
    expect(overlaps({ start: "09:00", durationMin: 60 }, { start: "10:00", durationMin: 60 })).toBe(false);
    expect(overlaps({ start: "09:00", durationMin: 45 }, { start: "10:30", durationMin: 60 })).toBe(false);
  });
});

describe("teléfonos, SINPE y comisiones", () => {
  it("normalizeWhatsapp", () => {
    expect(normalizeWhatsapp("8888-7777")).toBe("+50688887777");
    expect(normalizeWhatsapp("+506 8888 7777")).toBe("+50688887777");
    expect(normalizeWhatsapp("50688887777")).toBe("+50688887777");
    expect(normalizeWhatsapp("1234")).toBeNull();
    expect(normalizeWhatsapp("18887777")).toBeNull();
    expect(normalizeWhatsapp("abc")).toBeNull();
  });

  it("normalizeSinpePhone y normalizeSinpeReference", () => {
    expect(normalizeSinpePhone("88887777")).toBe("8888-7777");
    expect(normalizeSinpePhone("8888-7777")).toBe("8888-7777");
    expect(normalizeSinpePhone("888")).toBeNull();
    expect(normalizeSinpeReference(" ABC123 ")).toBe("ABC123");
    expect(normalizeSinpeReference("12345")).toBeNull();
    expect(normalizeSinpeReference("AB 12345")).toBeNull();
    expect(normalizeSinpeReference("A".repeat(31))).toBeNull();
    expect(normalizeSinpeReference("A".repeat(30))).not.toBeNull();
  });

  it("computeFees (3,5% + 1%) y changePct entero", () => {
    expect(computeFees(45_000)).toEqual({ gatewayFeeCRC: 1575, platformFeeCRC: 450, netToTrainerCRC: 42_975 });
    expect(changePct(310_000, 237_500)).toBe(31);
    expect(changePct(100, 200)).toBe(-50);
    expect(changePct(100, 0)).toBeNull();
  });
});

describe("CSV", () => {
  it("csvField escapa y neutraliza fórmulas", () => {
    expect(csvField("hola")).toBe("hola");
    expect(csvField('a,"b"')).toBe('"a,""b"""');
    expect(csvField("=SUMA(A1)")).toBe("'=SUMA(A1)");
    expect(csvField(-5)).toBe("-5");
  });

  it("buildCsv incluye la columna Tipo", () => {
    const payment: Payment = {
      id: "p1",
      trainerId: "t",
      clientId: "c",
      kind: "sesion_extra",
      amountCRC: 12_000,
      method: "card",
      status: "paid",
      reference: "ch_1",
      fees: computeFees(12_000),
      createdAt: "2026-12-21T18:00:00.000Z",
      confirmedAt: "2026-12-21T18:00:00.000Z",
    };
    const lines = buildCsv([{ payment, clientName: "Valeria Mora" }]).trim().split("\r\n");
    expect(lines[0]).toBe("Fecha,Cliente,Tipo,Monto (CRC),Método,Referencia,Comisión pasarela (CRC),Comisión plataforma (CRC),Neto (CRC)");
    expect(lines[1]).toBe("2026-12-21,Valeria Mora,Sesión extra,12000,Tarjeta,ch_1,420,120,11460");
  });
});
