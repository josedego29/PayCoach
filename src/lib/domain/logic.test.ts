import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  automaticReminderFor,
  buildCsv,
  clientStatus,
  computeFees,
  crDate,
  csvField,
  daysOverdue,
  extendCoverage,
  manualReminderKind,
  normalizeSinpeReference,
  normalizeWhatsapp,
  type ReminderContext,
} from "@/lib/domain/logic";
import type { Payment } from "@/lib/domain/types";

const monthly = { kind: "monthly" as const, sessionCount: null };
const sessions = { kind: "sessions" as const, sessionCount: 10 };
const T = "2026-12-18";

describe("fechas", () => {
  it("sumar un mes respeta fin de mes", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-03-31", 1)).toBe("2026-04-30");
  });
  it("addDays cruza meses", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("usa zona de Costa Rica (UTC-6)", () => {
    expect(crDate(new Date("2026-12-18T03:00:00Z"))).toBe("2026-12-17");
    expect(crDate("2026-12-18T07:00:00Z")).toBe("2026-12-18");
  });
});

describe("estado del cliente", () => {
  const status = (paidThrough: string | null) => clientStatus({ paidThrough, sessionsRemaining: null }, monthly, T);
  it("mensual en los bordes", () => {
    expect(status(null)).toBe("vencido");
    expect(status(addDays(T, -1))).toBe("vencido");
    expect(status(T)).toBe("por_vencer"); // 0 días
    expect(status(addDays(T, 3))).toBe("por_vencer"); // 3 días
    expect(status(addDays(T, 4))).toBe("al_dia"); // 4 días
  });
  it("sesiones", () => {
    const s = (n: number) => clientStatus({ paidThrough: null, sessionsRemaining: n }, sessions, T);
    expect(s(0)).toBe("vencido");
    expect(s(1)).toBe("por_vencer");
    expect(s(2)).toBe("al_dia");
  });
  it("días de atraso", () => {
    const c = (paidThrough: string | null) => ({ paidThrough, createdAt: "2026-12-10T12:00:00Z" });
    expect(daysOverdue(c(addDays(T, -4)), monthly, T)).toBe(4);
    expect(daysOverdue(c(addDays(T, 2)), monthly, T)).toBe(-2);
    expect(daysOverdue(c(null), sessions, T)).toBeNull();
  });
});

describe("extensión de cobertura", () => {
  it("al día: extiende desde su fecha", () => {
    const r = extendCoverage({ paidThrough: "2026-12-25", sessionsRemaining: null }, monthly, T);
    expect(r.paidThrough).toBe("2027-01-25");
  });
  it("vencido: cubre desde hoy", () => {
    const r = extendCoverage({ paidThrough: "2026-12-01", sessionsRemaining: null }, monthly, T);
    expect(r.paidThrough).toBe("2027-01-17");
    expect(extendCoverage({ paidThrough: null, sessionsRemaining: null }, monthly, T).paidThrough).toBe("2027-01-17");
  });
  it("sesiones suma el paquete", () => {
    expect(extendCoverage({ paidThrough: null, sessionsRemaining: 1 }, sessions, T).sessionsRemaining).toBe(11);
  });
});

describe("recordatorios", () => {
  const ctx = (paidThrough: string | null, extra: Partial<ReminderContext> = {}): ReminderContext => ({
    today: T,
    plan: monthly,
    client: { paidThrough, sessionsRemaining: null, createdAt: "2026-10-01T12:00:00Z" },
    periodReminders: [],
    sentToday: false,
    ...extra,
  });
  it("calendario mensual", () => {
    expect(automaticReminderFor(ctx(addDays(T, 3)))).toBe("upcoming");
    expect(automaticReminderFor(ctx(addDays(T, 4)))).toBeNull();
    expect(automaticReminderFor(ctx(T))).toBe("due_today");
    expect(automaticReminderFor(ctx(addDays(T, -1)))).toBe("overdue");
    expect(automaticReminderFor(ctx(addDays(T, -2)))).toBeNull();
    expect(automaticReminderFor(ctx(addDays(T, -3)))).toBe("overdue");
    expect(automaticReminderFor(ctx(addDays(T, -7)))).toBe("overdue");
    expect(automaticReminderFor(ctx(addDays(T, -8)))).toBeNull();
  });
  it("sesiones: aviso con 1 restante", () => {
    const c = ctx(null, { plan: sessions, client: { paidThrough: null, sessionsRemaining: 1, createdAt: "2026-10-01T00:00:00Z" } });
    expect(automaticReminderFor(c)).toBe("upcoming");
    expect(automaticReminderFor({ ...c, periodReminders: [{ kind: "upcoming", sentOn: T, automatic: true }], sentToday: false })).toBeNull();
  });
  it("máximo uno por día", () => {
    expect(automaticReminderFor(ctx(T, { sentToday: true }))).toBeNull();
  });
  it("máximo 3 automáticos por periodo (los manuales no cuentan)", () => {
    const auto = (kind: "upcoming" | "due_today" | "overdue") => ({ kind, sentOn: "2026-12-01", automatic: true });
    const three = [auto("upcoming"), auto("due_today"), auto("overdue")];
    expect(automaticReminderFor(ctx(addDays(T, -7), { periodReminders: three }))).toBeNull();
    expect(automaticReminderFor(ctx(addDays(T, -7), { periodReminders: three.slice(0, 2) }))).toBe("overdue");
    const manuals = three.map((r) => ({ ...r, automatic: false }));
    expect(automaticReminderFor(ctx(addDays(T, -7), { periodReminders: manuals }))).toBe("overdue");
  });
  it("manual: al día no aplica", () => {
    const base = { today: T, plan: monthly };
    const c = (p: string) => ({ paidThrough: p, sessionsRemaining: null, createdAt: "2026-10-01T00:00:00Z" });
    expect(manualReminderKind({ ...base, client: c(addDays(T, 10)) })).toBeNull();
    expect(manualReminderKind({ ...base, client: c(T) })).toBe("due_today");
    expect(manualReminderKind({ ...base, client: c(addDays(T, 2)) })).toBe("upcoming");
    expect(manualReminderKind({ ...base, client: c(addDays(T, -5)) })).toBe("overdue");
  });
});

describe("WhatsApp y SINPE", () => {
  it("normaliza WhatsApp CR", () => {
    expect(normalizeWhatsapp("8888-7777")).toBe("+50688887777");
    expect(normalizeWhatsapp("88887777")).toBe("+50688887777");
    expect(normalizeWhatsapp("+506 8888 7777")).toBe("+50688887777");
    expect(normalizeWhatsapp("506-8888-7777")).toBe("+50688887777");
    expect(normalizeWhatsapp("1234567")).toBeNull();
    expect(normalizeWhatsapp("+5218888777777")).toBeNull();
    expect(normalizeWhatsapp("abcdefgh")).toBeNull();
    expect(normalizeWhatsapp("")).toBeNull();
  });
  it("valida referencia SINPE", () => {
    expect(normalizeSinpeReference(" ABC123 ")).toBe("ABC123");
    expect(normalizeSinpeReference("12345")).toBeNull();
    expect(normalizeSinpeReference("a".repeat(31))).toBeNull();
    expect(normalizeSinpeReference("abc-123")).toBeNull();
  });
});

describe("comisiones", () => {
  it("redondea a colones y el neto cuadra", () => {
    expect(computeFees(35000)).toEqual({ gatewayFeeCRC: 1225, platformFeeCRC: 350, netToTrainerCRC: 33425 });
    const f = computeFees(12345);
    expect(f.gatewayFeeCRC).toBe(Math.round(12345 * 0.035));
    expect(Number.isInteger(f.platformFeeCRC)).toBe(true);
    expect(f.netToTrainerCRC).toBe(12345 - f.gatewayFeeCRC - f.platformFeeCRC);
  });
});

describe("CSV", () => {
  it("escapa comas, comillas y fórmulas", () => {
    expect(csvField('Pérez, "Juan"')).toBe('"Pérez, ""Juan"""');
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField(35000)).toBe("35000");
  });
  it("arma encabezado y filas", () => {
    const payment: Payment = {
      id: "p1", trainerId: "t", clientId: "c", amountCRC: 35000, method: "card", status: "paid",
      reference: "ch_1", fees: computeFees(35000), createdAt: "2026-12-10T18:00:00Z", confirmedAt: "2026-12-10T18:00:00Z",
    };
    const csv = buildCsv([{ payment, clientName: 'Ana, "la" Rojas' }]);
    const [header, row] = csv.split("\r\n");
    expect(header).toBe("Fecha,Cliente,Monto (CRC),Método,Referencia,Comisión pasarela (CRC),Comisión plataforma (CRC),Neto (CRC)");
    expect(row).toBe('2026-12-10,"Ana, ""la"" Rojas",35000,Tarjeta,ch_1,1225,350,33425');
  });
});
