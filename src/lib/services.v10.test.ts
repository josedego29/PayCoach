import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as svc from "@/lib/services";
import { formatUSD } from "@/lib/format";
import { db } from "@/lib/store/store";

const T = "trainer_andres";
const FAKE = "trainer_falso";
/** Lunes 21/12/2026, 12:00 en Costa Rica. */
const NOW = new Date("2026-12-21T18:00:00Z");
const MON = "2026-12-28";
const TUE = "2026-12-22";
const THU = "2026-12-24";
const FRI = "2026-12-25";
const RESERVED = "Ese horario está reservado para otro cliente.";

const named = (name: string) => svc.listClients(T).find((x) => x.client.name.startsWith(name))!;
const tokenOf = (name: string) => named(name).client.accessToken;
const idOf = (name: string) => named(name).client.id;
const slotsAt = (name: string, date: string) => svc.listFreeSlots(tokenOf(name), date, 1);
const starts = (name: string, date: string) => slotsAt(name, date).map((s) => s.start);
const fixedOf = (name: string) => svc.listClientRecurringSlots(T, idOf(name));
const progressOf = (name: string) => named(name).progress!;
const sessionsOf = (name: string) =>
  svc.listAgenda(T, svc.today(), 31).filter((e) => e.session.clientId === idOf(name) && e.session.attendance === "sin_marcar");
const autoOf = (name: string) => sessionsOf(name).filter((e) => e.recurring).map((e) => `${e.session.date} ${e.session.start}`);
const isBooked = (name: string, date: string) => sessionsOf(name).some((e) => e.session.date === date);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("horarios fijos: semilla y listas", () => {
  it("Valeria lunes y jueves 6:00; Daniel martes y jueves 7:30; Mariana a las 9:00, ordenados", () => {
    expect(svc.listRecurringSlots(T).map((r) => [r.weekday, r.start, r.clientName.split(" ")[0]])).toEqual([
      [1, "06:00", "Valeria"],
      [2, "07:30", "Daniel"],
      [4, "06:00", "Valeria"],
      [4, "07:30", "Daniel"],
      [6, "09:00", "Mariana"],
    ]);
    expect(svc.listRecurringSlots(FAKE)).toEqual([]);
    expect(svc.listClientRecurringSlots(FAKE, idOf("Valeria"))).toEqual([]);
    expect(svc.getMyRecurringSlots(tokenOf("Valeria")).map((r) => r.weekday)).toEqual([1, 4]);
    expect(svc.getMyRecurringSlots(tokenOf("Andrea"))).toEqual([]);
    expect(() => svc.getMyRecurringSlots("falso")).toThrow(/enlace/);
  });

  it("Valeria: sus sesiones futuras son del horario fijo y le falta agendar 1; Daniel se agenda solo", () => {
    expect(progressOf("Valeria")).toMatchObject({ booked: 2, toBook: 1 });
    expect(autoOf("Valeria")).toContain(`${THU} 06:00`);
    expect(autoOf("Daniel").length).toBeGreaterThan(0);
    expect(progressOf("Daniel").toBook).toBe(0);
  });
});

describe("horarios fijos: reservar, agendar solo y quitar", () => {
  it("reserva, valida y quita", () => {
    const added = svc.addRecurringSlot(T, idOf("Andrea"), 5, "16:00");
    expect(added).toMatchObject({ trainerId: T, clientId: idOf("Andrea"), weekday: 5, start: "16:00" });
    expect(() => svc.addRecurringSlot(T, idOf("Andrea"), 5, "16:00")).toThrow("Andrea ya tiene ese horario.");
    expect(() => svc.addRecurringSlot(T, idOf("Lucía"), 2, "07:30")).toThrow("Ese horario ya es fijo de Daniel.");
    expect(() => svc.addRecurringSlot(T, idOf("Lucía"), 0, "07:30")).toThrow(/no atendés/);
    expect(() => svc.addRecurringSlot(T, idOf("Lucía"), 2, "07:45")).toThrow(/horas de tus espacios/);
    expect(() => svc.addRecurringSlot(FAKE, idOf("Lucía"), 2, "09:00")).toThrow();
    expect(() => svc.addRecurringSlot(T, "nadie", 2, "09:00")).toThrow(/Cliente/);
    expect(() => svc.removeRecurringSlot(FAKE, added.id)).toThrow();
    svc.removeRecurringSlot(T, added.id);
    expect(fixedOf("Andrea")).toEqual([]);
    expect(() => svc.removeRecurringSlot(T, added.id)).toThrow(/ya no existe/);
  });

  it("máximo: sesiones por semana del paquete; 3 si es a tu ritmo", () => {
    expect(() => svc.addRecurringSlot(T, idOf("Valeria"), 6, "16:00")).toThrow(/hasta 2 horarios fijos/);
    svc.addRecurringSlot(T, idOf("Daniel"), 6, "16:00");
    expect(() => svc.addRecurringSlot(T, idOf("Daniel"), 6, "17:30")).toThrow(/hasta 3/);
    for (const start of ["09:00", "10:30", "16:00"]) svc.addRecurringSlot(T, idOf("Andrea"), 5, start);
    expect(() => svc.addRecurringSlot(T, idOf("Andrea"), 5, "17:30")).toThrow(/hasta 3/);
  });

  it("agenda cada semana sin pasar lo que queda por agendar, y es idempotente", () => {
    const before = progressOf("Andrea").toBook;
    expect(before).toBeGreaterThan(0);
    svc.addRecurringSlot(T, idOf("Andrea"), 5, "16:00");
    const auto = autoOf("Andrea");
    expect(auto).toEqual([`${FRI} 16:00`, "2027-01-08 16:00", "2027-01-15 16:00"].slice(0, before)); // el 1 de enero está bloqueado
    expect(progressOf("Andrea").toBook).toBe(before - auto.length);
    svc.setDemoTime(null);
    expect(autoOf("Andrea")).toEqual(auto);
  });

  it("no agenda la hora que ya pasó hoy ni pasa 4 semanas", () => {
    svc.addRecurringSlot(T, idOf("Andrea"), 1, "09:00"); // hoy lunes, ya son las 12:00
    expect(autoOf("Andrea").some((x) => x.startsWith(svc.today()))).toBe(false);
    expect(autoOf("Andrea").every((x) => x.slice(0, 10) < "2027-01-18")).toBe(true);
  });

  it("los días bloqueados se saltan sin gastar sesión; al desbloquear vuelven", () => {
    const toBook = progressOf("Valeria").toBook;
    svc.blockDays(T, THU, THU, "Feriado");
    expect(isBooked("Valeria", THU)).toBe(false);
    expect(progressOf("Valeria").toBook).toBe(toBook + 1);
    const block = svc.listBlockedDays(T, THU).find((b) => b.date === THU)!;
    svc.unblockDay(T, block.id);
    expect(autoOf("Valeria")).toContain(`${THU} 06:00`);
  });

  it("cancelar o mover no vuelve a crear esa fecha", () => {
    const first = sessionsOf("Valeria").find((e) => e.session.date === THU)!;
    svc.cancelSession(T, first.session.id);
    expect(isBooked("Valeria", THU)).toBe(false);
    svc.addRecurringSlot(T, idOf("Andrea"), 5, "16:00");
    const andrea = sessionsOf("Andrea").find((e) => e.recurring)!;
    const moved = svc.rescheduleMySession(tokenOf("Andrea"), andrea.session.id, TUE, "09:00");
    expect(moved.recurring).toBeUndefined();
    expect(autoOf("Andrea")).not.toContain(`${andrea.session.date} 16:00`);
  });

  it("una falta se marca igual y el horario sigue", () => {
    svc.advanceDemoClock(4); // viernes 25
    const thu = svc.listAgenda(T, THU, 1).find((e) => e.session.clientId === idOf("Valeria"))!;
    svc.markAttendance(T, thu.session.id, "no_asistio");
    expect(named("Valeria").progress!.used).toBe(6);
    expect(fixedOf("Valeria")).toHaveLength(2);
  });

  it("sin paquete pagado no agenda; al renovar retoma solo", async () => {
    svc.addRecurringSlot(T, idOf("Esteban"), 5, "16:00"); // vencido / agotado
    expect(autoOf("Esteban")).toEqual([]);
    await svc.buyPackage(tokenOf("Esteban"), "offer_8", "card");
    expect(autoOf("Esteban")).toContain(`${FRI} 16:00`);
  });

  it("quitar cancela las automáticas futuras sin marcar; las marcadas quedan", () => {
    const attended = named("Valeria").progress!.attended;
    for (const r of fixedOf("Valeria")) svc.removeRecurringSlot(T, r.id);
    expect(autoOf("Valeria")).toEqual([`${svc.today()} 06:00`]); // la de hoy ya empezó: queda
    expect(isBooked("Valeria", THU)).toBe(false);
    expect(named("Valeria").progress!.attended).toBe(attended);
    expect(starts("Andrea", "2027-01-04")).toContain("06:00");
  });
});

describe("horarios fijos: espacios del cliente", () => {
  it("otros no los ven; el dueño los ve con reservedForYou", () => {
    expect(starts("Andrea", MON)).not.toContain("06:00");
    expect(starts("Andrea", MON)).toContain("07:30");
    expect(starts("Andrea", "2026-12-29")).not.toContain("07:30");
    const mine = slotsAt("Valeria", "2027-01-04");
    expect(mine.find((s) => s.start === "06:00")?.reservedForYou).toBe(true);
    expect(mine.filter((s) => s.reservedForYou)).toHaveLength(1);
    expect(slotsAt("Valeria", FRI).some((s) => s.reservedForYou)).toBe(false);
  });

  it("con sesiones largas tampoco se puede pisar un horario fijo", () => {
    db().settings.sessionMinutes = 120;
    expect(starts("Andrea", MON)).not.toContain("07:30");
  });

  it("agendar y reagendar en el fijo de otro fallan; el dueño sí puede", () => {
    expect(() => svc.bookSession(tokenOf("Andrea"), MON, "06:00")).toThrow(RESERVED);
    const booked = svc.bookSession(tokenOf("Andrea"), MON, "09:00");
    expect(() => svc.rescheduleMySession(tokenOf("Andrea"), booked.session.id, THU, "07:30")).toThrow(RESERVED);
    expect(svc.bookSession(tokenOf("Valeria"), MON, "06:00").session.start).toBe("06:00");
  });

  it("el coach puede agregar y mover ahí", () => {
    expect(svc.addSessionForClient(T, idOf("Andrea"), MON, "06:00").session.start).toBe("06:00");
    const own = db().sessions.find((s) => s.clientId === idOf("Mariana") && s.date > svc.today())!;
    expect(svc.rescheduleSession(T, own.id, TUE, "12:00").session.date).toBe(TUE);
  });
});

describe("faltas seguidas al horario fijo", () => {
  const suggestions = () => svc.listNotifications(T).filter((n) => n.kind === "horario_fijo");
  /** Avanza hasta después de la sesión de Valeria de esa fecha y la marca. */
  const attend = (date: string, attendance: "asistio" | "no_asistio") => {
    const days = Math.round((Date.parse(date) - Date.parse(svc.today())) / 86_400_000) + 1;
    svc.advanceDemoClock(days);
    const entry = svc.listAgenda(T, date, 1).find((e) => e.session.clientId === idOf("Valeria"))!;
    svc.markAttendance(T, entry.session.id, attendance);
  };
  const markToday = (attendance: "asistio" | "no_asistio") => {
    const entry = svc.listAgenda(T, svc.today(), 1).find((e) => e.session.clientId === idOf("Valeria"))!;
    svc.markAttendance(T, entry.session.id, attendance);
  };

  it("la semilla abre con la sugerencia de Mariana", () => {
    expect(suggestions()).toMatchObject([{ clientName: "Mariana Solís", misses: 2 }]);
    // NOW es lunes: ayer fue domingo, así que sus faltas son sábados.
    expect((suggestions()[0] as { detail: string }).detail).toBe(
      "Mariana faltó 2 veces seguidas a su horario fijo (Sáb 9:00 a. m.). ¿Le quitás el horario fijo para que busque su espacio?",
    );
    expect(svc.getDashboard(T).hasNotifications).toBe(true);
    expect(svc.listNotifications(FAKE)).toEqual([]);
  });

  it("2 faltas seguidas la muestran; una asistencia reinicia la cuenta", () => {
    const valeria = () => suggestions().some((n) => "clientId" in n && n.clientId === idOf("Valeria"));
    markToday("no_asistio");
    expect(valeria()).toBe(false);
    attend(THU, "no_asistio");
    expect(valeria()).toBe(true);
    // La asistencia más nueva manda.
    const thu = svc.listAgenda(T, THU, 1).find((e) => e.session.clientId === idOf("Valeria"))!;
    svc.markAttendance(T, thu.session.id, "asistio");
    expect(valeria()).toBe(false);
  });

  it("'Mantener' la oculta hasta otras 2 faltas seguidas", () => {
    const valeria = () => suggestions().find((n) => "clientId" in n && n.clientId === idOf("Valeria"));
    markToday("no_asistio");
    attend(THU, "no_asistio");
    svc.dismissRecurringSuggestion(T, idOf("Valeria"));
    expect(valeria()).toBeUndefined();
    expect(() => svc.dismissRecurringSuggestion(FAKE, idOf("Valeria"))).toThrow();
    const next = svc.bookSession(tokenOf("Valeria"), MON, "06:00");
    svc.advanceDemoClock(4); // martes 29: ya pasó el lunes 28
    svc.markAttendance(T, next.session.id, "no_asistio");
    expect(valeria()).toBeUndefined(); // una sola desde "Mantener"
  });

  it("quitar el horario fijo la elimina y no vuelve con uno nuevo", () => {
    for (const r of fixedOf("Mariana")) svc.removeRecurringSlot(T, r.id);
    expect(suggestions()).toEqual([]);
    svc.addRecurringSlot(T, idOf("Mariana"), 6, "09:00");
    expect(suggestions()).toEqual([]);
  });
});

describe("membresía en dólares", () => {
  it("cuesta $19,99 y el historial guarda dólares", () => {
    expect(svc.getMembership(T).priceUSD).toBe(19.99);
    svc.advanceDemoClock(120);
    svc.setMembershipCard(T, "1234");
    expect(svc.payMembershipNow(T).history[0].amountUSD).toBe(19.99);
  });

  it("formatUSD usa coma decimal", () => {
    expect(formatUSD(19.99)).toBe("$19,99");
    expect(formatUSD(1234.5)).toBe("$1.234,50");
  });
});
