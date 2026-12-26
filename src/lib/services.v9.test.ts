import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as svc from "@/lib/services";
import { buildSeed } from "@/lib/store/seed";
import { db } from "@/lib/store/store";

const T = "trainer_andres";
const FAKE = "trainer_falso";
/** Lunes 21/12/2026, 12:00 en Costa Rica. */
const NOW = new Date("2026-12-21T18:00:00Z");

const named = (name: string) => svc.listClients(T).find((x) => x.client.name.startsWith(name))!;
const tokenOf = (name: string) => named(name).client.accessToken;
const idOf = (name: string) => named(name).client.id;
const futureOf = (name: string) =>
  db().sessions.filter((s) => s.clientId === idOf(name) && s.date > svc.today() && s.attendance === "sin_marcar");
/** Data URL con `bytes` bytes decodificados. */
const image = (bytes: number, type = "jpeg") => `data:image/${type};base64,${Buffer.alloc(bytes, 1).toString("base64")}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("días bloqueados", () => {
  it("la semilla bloquea el próximo 1 de enero como Feriado", () => {
    expect(svc.listBlockedDays(T, svc.today())).toMatchObject([{ date: "2027-01-01", reason: "Feriado", trainerId: T }]);
    expect(svc.listBlockedDays(T, "2027-01-02")).toEqual([]);
    expect(svc.listBlockedDays(FAKE, svc.today())).toEqual([]);
  });

  it("la semilla nunca agenda sesiones futuras el 1 de enero", () => {
    for (let day = 24; day <= 31; day++) {
      const state = buildSeed(new Date(`2026-12-${day}T18:00:00Z`));
      expect(state.sessions.filter((s) => s.date === "2027-01-01")).toEqual([]);
    }
  });

  it("bloquear un rango ignora los ya bloqueados; desbloquear", () => {
    const created = svc.blockDays(T, "2026-12-30", "2027-01-02", "  Vacaciones ");
    expect(created.map((b) => b.date)).toEqual(["2026-12-30", "2026-12-31", "2027-01-02"]);
    expect(created.every((b) => b.reason === "Vacaciones")).toBe(true);
    expect(svc.blockDays(T, "2026-12-30", "2027-01-02", null)).toEqual([]);
    expect(svc.listBlockedDays(T, "2026-12-31").map((b) => b.date)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
    svc.unblockDay(T, created[0].id);
    expect(svc.listBlockedDays(T, svc.today()).map((b) => b.date)).not.toContain("2026-12-30");
    expect(() => svc.unblockDay(T, created[0].id)).toThrow(/ya no está bloqueado/);
    expect(() => svc.unblockDay(FAKE, created[1].id)).toThrow();
  });

  it("el cliente ve los días bloqueados de su coach, sin ids", () => {
    const token = tokenOf("Valeria");
    expect(svc.listBlockedDaysForClient(token, svc.today(), 14)).toEqual([{ date: "2027-01-01", reason: "Feriado" }]);
    expect(svc.listBlockedDaysForClient(token, svc.today(), 11)).toEqual([]);
    expect(() => svc.listBlockedDaysForClient("falso", svc.today(), 7)).toThrow(/enlace/);
    expect(() => svc.listBlockedDaysForClient(token, "ayer", 7)).toThrow(/fecha/);
    for (const days of [0, 91, 1.5]) expect(() => svc.listBlockedDaysForClient(token, svc.today(), days)).toThrow(/1 a 90/);
  });

  it("la semilla: última medición ayer y la sesión de hoy de Valeria tiene rutina", () => {
    for (let day = 21; day <= 27; day++) {
      const state = buildSeed(new Date(`2026-12-${day}T18:00:00Z`));
      const ses = state.sessions.filter((s) => s.clientId === "client_valeria");
      expect(ses.every((s) => s.routineId)).toBe(true);
      const last = state.measurements.filter((m) => m.clientId === "client_valeria").map((m) => m.date).sort().at(-1);
      expect(last).toBe(`2026-12-${day - 1}`);
    }
  });

  it("hoy se puede; rango máximo de 60 días y motivo de 40 caracteres", () => {
    expect(svc.blockDays(T, svc.today(), svc.today(), "")[0].reason).toBeNull();
    expect(svc.blockDays(T, "2027-02-01", "2027-04-01", "x".repeat(40))).toHaveLength(60);
    expect(() => svc.blockDays(T, "2027-05-01", "2027-06-30", null)).toThrow(/60 días/);
    expect(() => svc.blockDays(T, "2027-05-01", "2027-05-01", "x".repeat(41))).toThrow(/40 caracteres/);
  });

  it("rango inválido, pasado o de otro coach → Error", () => {
    expect(() => svc.blockDays(T, "2026-12-30", "2026-12-29", null)).toThrow(/antes de la inicial/);
    expect(() => svc.blockDays(T, "2026-12-20", "2026-12-22", null)).toThrow(/ya pasaron/);
    expect(() => svc.blockDays(T, "2027-02-30", "2027-03-01", null)).toThrow(/no es válida/);
    expect(() => svc.blockDays(FAKE, "2026-12-30", "2026-12-30", null)).toThrow();
    expect(() => svc.sessionsOnDays(T, "2026-12-30", "2026-12-29")).toThrow();
    expect(() => svc.listBlockedDays(T, "ayer")).toThrow();
  });

  it("sessionsOnDays: solo sin marcar, ordenadas, sin cancelar nada al bloquear", () => {
    const before = db().sessions.length;
    const found = svc.sessionsOnDays(T, "2026-12-21", "2026-12-22");
    expect(found.length).toBeGreaterThan(4);
    expect(found.every((e) => e.session.attendance === "sin_marcar" && e.session.date >= "2026-12-21" && e.session.date <= "2026-12-22")).toBe(true);
    const keys = found.map((e) => `${e.session.date} ${e.session.start}`);
    expect(keys).toEqual([...keys].sort());
    svc.blockDays(T, "2026-12-22", "2026-12-22", null);
    expect(db().sessions).toHaveLength(before);
    expect(svc.sessionsOnDays(FAKE, "2026-12-21", "2026-12-22")).toEqual([]);
  });

  it("listFreeSlots salta los días bloqueados", () => {
    const tk = tokenOf("Valeria");
    expect(svc.listFreeSlots(tk, "2027-01-01", 1)).toEqual([]);
    svc.blockDays(T, "2026-12-28", "2026-12-28", null);
    const dates = new Set(svc.listFreeSlots(tk, "2026-12-28", 2).map((s) => s.date));
    expect([...dates]).toEqual(["2026-12-29"]);
    svc.unblockDay(T, svc.listBlockedDays(T, "2026-12-28")[0].id);
    expect(svc.listFreeSlots(tk, "2026-12-28", 1)).toHaveLength(6);
  });

  it("el cliente no puede agendar ni reagendar en un día bloqueado", () => {
    // Andrea: paquete de 8 semanas, así el 1 de enero cae dentro de la vigencia.
    const tk = tokenOf("Andrea");
    expect(() => svc.bookSession(tk, "2027-01-01", "07:30")).toThrow("Andrés bloqueó el 1 de enero (Feriado).");
    const session = futureOf("Andrea")[0];
    expect(() => svc.rescheduleMySession(tk, session.id, "2027-01-01", "07:30")).toThrow("Andrés bloqueó el 1 de enero (Feriado).");
    svc.blockDays(T, "2026-12-29", "2026-12-29", null);
    expect(() => svc.bookSession(tk, "2026-12-29", "07:30")).toThrow("Andrés bloqueó el 29 de diciembre.");
    expect(svc.getRescheduleAllowance(tk)!.used).toBe(0);
  });

  it("el coach no puede mover ni agregar en un día bloqueado", () => {
    const session = futureOf("Daniel")[0];
    expect(() => svc.rescheduleSession(T, session.id, "2027-01-01", "07:30")).toThrow("Ese día está bloqueado.");
    expect(() => svc.addSessionForClient(T, idOf("Daniel"), "2027-01-01", "07:30")).toThrow("Ese día está bloqueado.");
    expect(svc.addSessionForClient(T, idOf("Daniel"), "2026-12-29", "07:30").session.date).toBe("2026-12-29");
  });
});

describe("SINPE con comprobante", () => {
  const buy = (ref?: string, receipt?: string | null) => svc.buyPackage(tokenOf("Carolina"), "offer_8", "sinpe", ref, receipt);

  it("la semilla trae un SINPE pendiente con comprobante de ejemplo en SVG", () => {
    const withReceipt = svc.listAwaitingSinpe(T).filter((a) => a.payment.receiptDataUrl);
    expect(withReceipt).toHaveLength(1);
    const url = withReceipt[0].payment.receiptDataUrl!;
    expect(url.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const svgText = Buffer.from(url.split(",")[1], "base64").toString("utf8");
    for (const text of ["Comprobante de ejemplo", "SINPE M&#243;vil", "&#8353;60.000", "8888-0000 &#8594; Andr", "21/12/2026", "Datos de ejemplo"]) {
      expect(svgText).toContain(text);
    }
  });

  it("basta el comprobante, sin referencia; queda en el pago", async () => {
    const receipt = image(300 * 1024, "png");
    const payment = await buy(undefined, receipt);
    expect(payment).toMatchObject({ status: "pending_confirmation", reference: "", receiptDataUrl: receipt });
    expect(svc.listAwaitingSinpe(T).find((a) => a.payment.id === payment.id)!.payment.receiptDataUrl).toBe(receipt);
    expect(svc.listPayments(T, idOf("Carolina"))[0].receiptDataUrl).toBe(receipt);
  });

  it("dos comprobantes sin referencia no chocan como referencia repetida", async () => {
    await buy("", image(30));
    await expect(svc.buyPackage(tokenOf("Esteban"), "offer_8", "sinpe", "  ", image(30, "webp"))).resolves.toMatchObject({ reference: "" });
  });

  it("comprobante inválido o muy pesado → Error, aunque haya referencia", async () => {
    for (const bad of ["data:image/svg+xml;base64,PHN2Zy8+", "data:image/gif;base64,AAAA", "https://x.test/a.png", "data:image/png;base64,abc"]) {
      await expect(buy("CARO123456", bad)).rejects.toThrow(/PNG, JPG o WebP/);
    }
    await expect(buy(undefined, image(300 * 1024 + 1))).rejects.toThrow(/300 KB/);
    expect(svc.listAwaitingSinpe(T)).toHaveLength(2);
  });

  it("sin referencia ni comprobante → Error; referencia mal escrita también", async () => {
    await expect(buy()).rejects.toThrow(/comprobante/);
    await expect(buy("   ", null)).rejects.toThrow(/comprobante/);
    await expect(buy("123", image(30))).rejects.toThrow(/entre 6 y 30/);
  });
});

describe("sesión extra por SINPE", () => {
  it("queda por confirmar y al confirmar suma una sesión", async () => {
    const tk = tokenOf("Valeria");
    const before = named("Valeria").progress!.total;
    const receipt = image(60);
    const payment = await svc.buyExtraSessionSinpe(tk, null, receipt);
    expect(payment).toMatchObject({ kind: "sesion_extra", method: "sinpe", status: "pending_confirmation", amountCRC: 12_000, receiptDataUrl: receipt });
    expect(named("Valeria")).toMatchObject({ statusDetail: "SINPE por confirmar" });
    expect(named("Valeria").progress!.total).toBe(before);
    await expect(svc.buyExtraSessionSinpe(tk, "OTRA123456", null)).rejects.toThrow(/por confirmar/);
    await expect(svc.buyExtraSession(tk)).rejects.toThrow(/por confirmar/);
    svc.confirmSinpe(T, payment.id);
    expect(named("Valeria").progress!.total).toBe(before + 1);
    expect(named("Valeria").pkg!.extraSessions).toBe(1);
  });

  it("rechazar no suma ni toca el paquete", async () => {
    const tk = tokenOf("Valeria");
    const pkg = named("Valeria").pkg!;
    const payment = await svc.buyExtraSessionSinpe(tk, "EXTRA12345", null);
    expect(svc.rejectSinpe(T, payment.id).status).toBe("failed");
    expect(named("Valeria").pkg).toEqual(pkg);
  });

  it("requiere paquete pagado, datos y enlace válido", async () => {
    await expect(svc.buyExtraSessionSinpe(tokenOf("Valeria"), null, null)).rejects.toThrow(/comprobante/);
    await expect(svc.buyExtraSessionSinpe("token-malo", "EXTRA12345", null)).rejects.toThrow(/enlace/);
    const client = svc.createClient(T, { name: "Ana", whatsapp: "8888-7777", goal: "Tonificar", offerId: "offer_8", method: "sinpe" });
    db().packages = db().packages.filter((p) => p.clientId !== client.id);
    await expect(svc.buyExtraSessionSinpe(client.accessToken, "EXTRA12345", null)).rejects.toThrow(/paquete pagado/);
  });
});

describe("SINPE de solo lectura", () => {
  it("getCoachSinpeForClient", () => {
    expect(svc.getCoachSinpeForClient(tokenOf("Valeria"))).toEqual({ phone: "8888-0000", coachName: "Andrés Mora" });
    expect(() => svc.getCoachSinpeForClient("token-malo")).toThrow();
  });

  it("updateClientSettings ignora sinpePhone sin dar error", () => {
    const tk = tokenOf("Valeria");
    const before = named("Valeria").client.sinpePhone;
    for (const sinpePhone of ["88881234", "123"]) expect(svc.updateClientSettings(tk, { sinpePhone }).sinpePhone).toBe(before);
  });
});

describe("mediciones que registra el coach", () => {
  const values = { peso: 70.25, grasa: 26, musculo: 30 };
  const add = (date: string, v = values) => svc.addMeasurement(T, idOf("Valeria"), date, v);
  const weight = () => svc.getClientMeasureSeries(T, idOf("Valeria")).find((s) => s.key === "peso")!.points;

  it("lista de la más nueva a la más vieja", () => {
    const list = svc.listClientMeasurements(T, idOf("Valeria"));
    expect(list).toHaveLength(6);
    expect(list.map((m) => m.date)).toEqual([...list.map((m) => m.date)].sort().reverse());
  });

  it("registra con 1 decimal y el mismo día reemplaza", () => {
    const first = add(svc.today());
    expect(first.values.peso).toBe(70.3);
    const again = add(svc.today(), { ...values, peso: 69 });
    expect(again.id).toBe(first.id);
    const list = svc.listClientMeasurements(T, idOf("Valeria"));
    expect(list.filter((m) => m.date === svc.today())).toHaveLength(1);
    expect(list[0].values.peso).toBe(69);
  });

  it("un punto por mes (la última del mes), igual para coach y cliente; borrar lo revierte", () => {
    const months = weight().length;
    add("2026-12-05", { ...values, peso: 75 });
    expect(weight()).toHaveLength(months);
    expect(weight().at(-1)).toEqual({ month: "2026-12", value: 72.4 }); // la del 21 es posterior
    const latest = svc.listClientMeasurements(T, idOf("Valeria"))[0];
    svc.deleteMeasurement(T, latest.id);
    expect(weight().at(-1)).toEqual({ month: "2026-12", value: 75 });
    expect(svc.listMeasureSeries(tokenOf("Valeria"))).toEqual(svc.getClientMeasureSeries(T, idOf("Valeria")));
  });

  it("valida rangos y fecha no futura", () => {
    for (const bad of [{ peso: 19.9 }, { peso: 301 }, { grasa: 2 }, { grasa: 71 }, { musculo: 9 }, { musculo: 121 }, { peso: NaN }]) {
      expect(() => add(svc.today(), { ...values, ...bad })).toThrow(/entre/);
    }
    expect(() => add(svc.today(), { peso: 70 } as never)).toThrow(/entre/);
    expect(() => add("2026-12-22")).toThrow(/futura/);
    expect(() => add("2026-02-30")).toThrow(/no es válida/);
    expect(add("2026-01-01", { peso: 20, grasa: 70, musculo: 120 }).date).toBe("2026-01-01");
  });

  it("filtra por coach", () => {
    const id = svc.listClientMeasurements(T, idOf("Valeria"))[0].id;
    expect(svc.listClientMeasurements(FAKE, idOf("Valeria"))).toEqual([]);
    expect(svc.getClientMeasureSeries(FAKE, idOf("Valeria"))).toEqual([]);
    expect(() => svc.addMeasurement(FAKE, idOf("Valeria"), svc.today(), values)).toThrow();
    expect(() => svc.deleteMeasurement(FAKE, id)).toThrow();
    expect(() => svc.deleteMeasurement(T, "med_no_existe")).toThrow(/medición/);
  });
});

describe("cuidado de la cuota de localStorage", () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("rechazar un SINPE borra su comprobante", () => {
    const { payment } = svc.listAwaitingSinpe(T).find((a) => a.payment.receiptDataUrl)!;
    expect(svc.rejectSinpe(T, payment.id).receiptDataUrl).toBeNull();
    expect(svc.listPayments(T).find((p) => p.id === payment.id)!.receiptDataUrl).toBeNull();
  });

  it("solo los 5 confirmados más recientes conservan comprobante; los pendientes siempre", async () => {
    const tk = tokenOf("Valeria");
    const pending = svc.listAwaitingSinpe(T).find((a) => a.payment.receiptDataUrl)!.payment;
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) {
      vi.setSystemTime(new Date(NOW.getTime() + i * 60_000));
      const p = await svc.buyExtraSessionSinpe(tk, null, image(30 + i));
      svc.confirmSinpe(T, p.id);
      ids.push(p.id);
    }
    const byId = new Map(svc.listPayments(T).map((p) => [p.id, p]));
    expect(ids.map((id) => byId.get(id)!.receiptDataUrl !== null)).toEqual([false, false, true, true, true, true, true]);
    expect(byId.get(pending.id)!.receiptDataUrl).toBe(pending.receiptDataUrl);
  });

  it("sin espacio: Error en español y el cambio se deshace", async () => {
    let full = false;
    const data = new Map<string, string>();
    const localStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new DOMException("lleno", "QuotaExceededError");
        data.set(k, v);
      },
      removeItem: (k: string) => void data.delete(k),
    };
    vi.resetModules();
    (globalThis as { window?: unknown }).window = { localStorage };
    const fresh = await import("@/lib/services");
    const tk = fresh.getActiveClientToken();
    const before = fresh.getClientPackage(tk)!;
    const version = fresh.getStoreVersion();
    full = true;
    await expect(fresh.buyExtraSessionSinpe(tk, null, image(30))).rejects.toThrow(
      "No hay espacio en este teléfono para guardar el comprobante. Probá con una foto más liviana.",
    );
    expect(fresh.getClientPackage(tk)).toEqual(before);
    expect(fresh.getStoreVersion()).toBe(version);
    full = false;
    await expect(fresh.buyExtraSessionSinpe(tk, null, image(30))).resolves.toMatchObject({ status: "pending_confirmation" });
  });

  it("si nunca se pudo guardar (cuota cero), el demo sigue en memoria", async () => {
    vi.resetModules();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new DOMException("lleno", "QuotaExceededError");
        },
        removeItem: () => {},
      },
    };
    const fresh = await import("@/lib/services");
    expect(() => fresh.advanceDemoClock(1)).not.toThrow();
  });
});
