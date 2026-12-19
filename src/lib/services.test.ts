import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload, getPaymentProvider } from "@/lib/payments/mock-gateway";
import { InvalidSignatureError, MOCK_SIGNATURE_HEADER, type WebhookEvent } from "@/lib/payments/types";
import { processWebhookEvent } from "@/lib/payments/webhook";
import { addDays, changePct, crDate, previousMonthRange } from "@/lib/domain/logic";
import { MUSCLE_GROUPS, type RoutineExerciseInput, type RoutineInput } from "@/lib/domain/types";
import { parseYouTubeId, youTubeEmbedUrl } from "@/lib/format";
import * as svc from "@/lib/services";
import { db } from "@/lib/store/store";

const ANDRES = "trainer_andres";
const SOFIA = "trainer_sofia";

function named(trainerId: string, name: string) {
  const c = svc.listClients(trainerId).find((x) => x.client.name.startsWith(name));
  if (!c) throw new Error("cliente semilla no encontrado: " + name);
  return c;
}

/** Simula la entrega del webhook: verifica la firma con el proveedor y procesa el evento. */
async function deliver(event: WebhookEvent, signature?: string) {
  const raw = JSON.stringify(event);
  const headers = new Headers({ [MOCK_SIGNATURE_HEADER]: signature ?? (await signPayload(raw)) });
  return processWebhookEvent(await getPaymentProvider().verifyWebhook(raw, headers));
}

async function checkoutEvent(token: string, type: WebhookEvent["type"] = "payment.succeeded", id = "evt_1") {
  const { checkoutUrl } = await svc.startGatewayCheckout(token, "card");
  const sessionId = new URL(checkoutUrl, "http://x").searchParams.get("session")!;
  const view = svc.getMockCheckout(sessionId)!;
  const portal = svc.getClientPortal(token)!;
  const event: WebhookEvent = {
    id,
    type,
    data: {
      sessionId,
      merchantAccountId: portal.trainer.merchantAccountId!,
      clientId: portal.client.id,
      amountCRC: view.amountCRC,
      method: "card",
      reference: "ch_test_1",
      gatewayFeeCRC: 1225,
      platformFeeCRC: 350,
    },
  };
  return event;
}

beforeEach(() => svc.resetDemo());

describe("semilla", () => {
  it("tiene los estados mezclados y total del mes > 0", () => {
    const statuses = svc.listClients(ANDRES).map((c) => c.status);
    expect(statuses.filter((s) => s === "vencido")).toHaveLength(2);
    expect(statuses.filter((s) => s === "por_vencer")).toHaveLength(3); // 2 mensuales + 1 de sesiones
    expect(statuses.filter((s) => s === "al_dia")).toHaveLength(2);
    expect(svc.listAwaitingConfirmation(ANDRES)).toHaveLength(1);
    expect(svc.monthTotal(ANDRES, svc.today().slice(0, 7))).toBeGreaterThan(0);
    expect(svc.listClients(SOFIA)).toHaveLength(3);
  });
});

describe("webhook", () => {
  it("firma válida crea un pago y extiende cobertura", async () => {
    const fer = named(ANDRES, "Fernanda");
    expect(await deliver(await checkoutEvent(fer.client.accessToken))).toEqual({ duplicate: false });
    const payments = svc.listPayments(ANDRES, fer.client.id);
    expect(payments[0]).toMatchObject({ status: "paid", method: "card", reference: "ch_test_1" });
    expect(payments[0].fees?.netToTrainerCRC).toBe(35000 - 1225 - 350);
    expect(payments[0].confirmedAt).not.toBeNull();
    expect(svc.getClient(ANDRES, fer.client.id)!.status).toBe("al_dia");
  });

  it("firma inválida se rechaza y no crea nada", async () => {
    const ev = await checkoutEvent(named(ANDRES, "Fernanda").client.accessToken);
    const before = svc.listPayments(ANDRES).length;
    await expect(deliver(ev, "0".repeat(64))).rejects.toThrow(InvalidSignatureError);
    await expect(deliver(ev, "zzz")).rejects.toThrow(InvalidSignatureError);
    await expect(getPaymentProvider().verifyWebhook(JSON.stringify(ev), new Headers())).rejects.toThrow(InvalidSignatureError);
    expect(svc.listPayments(ANDRES)).toHaveLength(before);
  });

  it("es idempotente: el mismo evento dos veces crea un solo pago", async () => {
    const ev = await checkoutEvent(named(ANDRES, "Fernanda").client.accessToken);
    const before = svc.listPayments(ANDRES).length;
    expect(await deliver(ev)).toEqual({ duplicate: false });
    expect(await deliver(ev)).toEqual({ duplicate: true });
    expect(svc.listPayments(ANDRES)).toHaveLength(before + 1);
  });

  it("payment.failed crea un pago fallido sin extender cobertura", async () => {
    const fer = named(ANDRES, "Fernanda");
    await deliver(await checkoutEvent(fer.client.accessToken, "payment.failed"));
    expect(svc.listPayments(ANDRES, fer.client.id)[0]).toMatchObject({ status: "failed", fees: null, confirmedAt: null });
    expect(svc.getClient(ANDRES, fer.client.id)!.status).toBe("vencido");
  });

  it("rechaza merchantAccountId de otro entrenador", async () => {
    const ev = await checkoutEvent(named(ANDRES, "Fernanda").client.accessToken);
    ev.data.merchantAccountId = "acct_mock_otro";
    await expect(deliver(ev)).rejects.toThrow();
  });

  it("payload inválido con firma correcta se rechaza", async () => {
    const raw = JSON.stringify({ foo: "bar" });
    const headers = new Headers({ [MOCK_SIGNATURE_HEADER]: await signPayload(raw) });
    await expect(getPaymentProvider().verifyWebhook(raw, headers)).rejects.toThrow(/inválido/);
  });

  it("completeMockCheckout firma y procesa el webhook sin red", async () => {
    const fer = named(ANDRES, "Fernanda");
    const { checkoutUrl } = await svc.startGatewayCheckout(fer.client.accessToken, "card");
    expect(checkoutUrl).toMatch(/^\/pasarela\/\?session=cs_/);
    const sessionId = new URL(checkoutUrl, "http://x").searchParams.get("session")!;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    try {
      const view = await svc.completeMockCheckout(sessionId, "succeed");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(view.status).toBe("completed");
      expect(view.returnUrl).toBe(`/c/?token=${fer.client.accessToken}`);
      expect(svc.getClient(ANDRES, fer.client.id)!.status).toBe("al_dia");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("completeMockCheckout es idempotente: segunda llamada no duplica el pago", async () => {
    const fer = named(ANDRES, "Fernanda");
    const { checkoutUrl } = await svc.startGatewayCheckout(fer.client.accessToken, "card");
    const sessionId = new URL(checkoutUrl, "http://x").searchParams.get("session")!;
    await svc.completeMockCheckout(sessionId, "succeed");
    const count = svc.listPayments(ANDRES, fer.client.id).length;
    await svc.completeMockCheckout(sessionId, "succeed");
    expect(svc.listPayments(ANDRES, fer.client.id)).toHaveLength(count);
  });
});

describe("persistencia y suscripciones", () => {
  function fakeStorage(): Storage {
    const m = new Map<string, string>();
    return {
      get length() {
        return m.size;
      },
      clear: () => m.clear(),
      getItem: (k) => m.get(k) ?? null,
      key: (i) => [...m.keys()][i] ?? null,
      removeItem: (k) => void m.delete(k),
      setItem: (k, v) => void m.set(k, String(v)),
    };
  }
  let storage: Storage;
  beforeEach(() => {
    storage = fakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
    vi.resetModules();
    return () => {
      vi.unstubAllGlobals();
    };
  });

  it("muta, y una nueva instancia del store lee lo guardado (incluye Set y Map)", async () => {
    const a = await import("@/lib/services");
    const store1 = await import("@/lib/store/store");
    const fer = a.listClients(ANDRES).find((c) => c.client.name.startsWith("Fernanda"))!;
    const { checkoutUrl } = await a.startGatewayCheckout(fer.client.accessToken, "card");
    const sessionId = new URL(checkoutUrl, "http://x").searchParams.get("session")!;
    await a.completeMockCheckout(sessionId, "succeed");
    a.advanceDemoClock(2);
    a.setActiveTrainer(ANDRES);
    const processed = [...store1.db().processedEvents];
    expect(processed).toHaveLength(1);

    vi.resetModules();
    const b = await import("@/lib/services");
    const store2 = await import("@/lib/store/store");
    expect(store2).not.toBe(store1);
    expect(store2.db().processedEvents).toBeInstanceOf(Set);
    expect([...store2.db().processedEvents]).toEqual(processed);
    expect(store2.db().checkoutSessions).toBeInstanceOf(Map);
    expect(store2.db().checkoutSessions.get(sessionId)?.status).toBe("completed");
    expect(b.today()).toBe(a.today());
    expect(b.listPayments(ANDRES, fer.client.id)[0].status).toBe("paid");
    expect(b.getActiveTrainerId()).toBe(ANDRES);
  });

  it("persiste los videos del coach", async () => {
    const a = await import("@/lib/services");
    a.setExerciseVideo(ANDRES, "Plank", "https://youtu.be/dQw4w9WgXcQ");
    vi.resetModules();
    const b = await import("@/lib/services");
    expect(b.getExerciseVideo(ANDRES, "Plank")?.youtubeId).toBe("dQw4w9WgXcQ");
    expect(b.getExerciseVideo(SOFIA, "Plank")?.source).not.toBe("coach");
  });

  it("JSON corrupto o versión distinta vuelve a la semilla", async () => {
    storage.setItem("paycoach-demo-v4", "{no es json");
    let s = await import("@/lib/services");
    expect(s.listClients(ANDRES)).toHaveLength(7);

    storage.setItem("paycoach-demo-v4", JSON.stringify({ v: 99, state: {} }));
    vi.resetModules();
    s = await import("@/lib/services");
    expect(s.listClients(ANDRES)).toHaveLength(7);
  });

  it("persiste horarios, ajustes y cliente activo; resiembra con datos v1 guardados", async () => {
    const a = await import("@/lib/services");
    const token = a.listDemoClients()[0].accessToken;
    a.setActiveClientToken(token);
    a.updateClientSettings(token, { paymentReminders: false });
    expect(JSON.parse(storage.getItem("paycoach-demo-v4")!).state.scheduleSlots.length).toBeGreaterThan(20);
    vi.resetModules();
    const b = await import("@/lib/services");
    expect(b.getActiveClientToken()).toBe(token);
    expect(b.getClientSettings(token).paymentReminders).toBe(false);
    expect(b.listRoutines(token).length).toBeGreaterThanOrEqual(2);
    expect(b.listMeasurements(token).length).toBeGreaterThanOrEqual(5);
    b.resetDemo();
    expect(b.getActiveClientToken()).toBeNull();

    // Datos de la v1 (clave vieja o versión 1 bajo la clave nueva): se ignoran y se resiembra.
    storage.clear();
    storage.setItem("paycoach-demo-v1", JSON.stringify({ v: 1, state: { trainers: [] } }));
    storage.setItem("paycoach-demo-v4", JSON.stringify({ v: 1, state: { trainers: [] } }));
    vi.resetModules();
    const c = await import("@/lib/services");
    expect(c.listClients(ANDRES)).toHaveLength(7);
    expect(c.listTodayAgenda(ANDRES).length).toBeGreaterThanOrEqual(3);

    // Datos v2 (clave anterior o versión 2 bajo la clave nueva): se ignoran y se resiembra.
    storage.clear();
    storage.setItem("paycoach-demo-v2", JSON.stringify({ v: 2, state: { trainers: [] } }));
    storage.setItem("paycoach-demo-v4", JSON.stringify({ v: 2, state: { trainers: [] } }));
    vi.resetModules();
    const d = await import("@/lib/services");
    expect(d.listClients(ANDRES)).toHaveLength(7);
    const seeded = d.listRoutines(d.listDemoClients()[0].accessToken);
    expect(seeded.length).toBeGreaterThanOrEqual(2);
    for (const r of seeded) for (const e of r.exercises) expect(d.getLibraryExercise(e.exerciseId!)).not.toBeNull();
  });

  it("persiste las rutinas asignadas y sus series/repeticiones", async () => {
    const a = await import("@/lib/services");
    const ana = a.listClients(ANDRES)[0].client;
    const r = a.assignRoutine(ANDRES, ana.id, {
      name: "Prueba",
      weekdays: [2],
      exercises: [{ exerciseId: "Plank", sets: 3, reps: "45 s", restSec: 30, note: null }],
    });
    vi.resetModules();
    const b = await import("@/lib/services");
    expect(b.listClientRoutines(ANDRES, ana.id)[0].id).toBe(r.id);
    expect(b.getRoutineInput(ANDRES, r.id)?.exercises[0]).toMatchObject({ sets: 3, reps: "45 s", restSec: 30 });
  });

  it("subscribe notifica y getStoreVersion cambia solo en mutaciones", async () => {
    const s = await import("@/lib/services");
    const listener = vi.fn();
    const off = s.subscribe(listener);
    const v0 = s.getStoreVersion();
    s.listClients(ANDRES);
    s.listPending(ANDRES);
    s.getClientPortal(s.listClients(ANDRES)[0].client.accessToken);
    expect(s.getStoreVersion()).toBe(v0);
    expect(listener).not.toHaveBeenCalled();
    s.advanceDemoClock(1);
    expect(s.getStoreVersion()).toBeGreaterThan(v0);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    s.advanceDemoClock(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("resetDemo borra lo guardado y el entrenador activo", async () => {
    const s = await import("@/lib/services");
    s.setActiveTrainer(SOFIA);
    s.advanceDemoClock(3);
    s.resetDemo();
    expect(s.getActiveTrainerId()).toBeNull();
    expect(JSON.parse(storage.getItem("paycoach-demo-v4")!).state.clockOffsetDays).toBe(0);
    expect(() => s.setActiveTrainer("nadie")).toThrow();
  });
});

describe("plan gratis", () => {
  it("límite de 3 clientes", () => {
    const plan = svc.listPlans(SOFIA)[0];
    expect(() => svc.createClient(SOFIA, { name: "Nuevo", whatsapp: "8888-0000", planId: plan.id, preferredMethod: "sinpe_manual" })).toThrow(/3 clientes/);
  });
  it("no acepta tarjeta ni SINPE automático", () => {
    svc.resetDemo();
    // Sofía está en el límite; probar con un entrenador gratis vacío no existe, así que el
    // método se valida antes del límite.
    const plan = svc.listPlans(SOFIA)[0];
    expect(() => svc.createClient(SOFIA, { name: "Nuevo", whatsapp: "8888-0000", planId: plan.id, preferredMethod: "card" })).toThrow(/SINPE manual/);
  });
  it("sus clientes no pueden iniciar checkout de pasarela", async () => {
    const marta = named(SOFIA, "Marta");
    await expect(svc.startGatewayCheckout(marta.client.accessToken, "card")).rejects.toThrow();
    expect(svc.getClientPortal(marta.client.accessToken)!.availableMethods).toEqual(["sinpe_manual"]);
  });
  it("plan pagado crea cliente con WhatsApp normalizado", () => {
    const plan = svc.listPlans(ANDRES)[0];
    const c = svc.createClient(ANDRES, { name: " Luis ", whatsapp: "8888-7777", planId: plan.id, preferredMethod: "card" });
    expect(c).toMatchObject({ name: "Luis", whatsapp: "+50688887777", paidThrough: null });
    expect(() => svc.createClient(ANDRES, { name: "X", whatsapp: "123", planId: plan.id, preferredMethod: "card" })).toThrow(/WhatsApp/);
    expect(() => svc.createClient(ANDRES, { name: "X", whatsapp: "88887777", planId: svc.listPlans(SOFIA)[0].id, preferredMethod: "card" })).toThrow();
  });
});

describe("aislamiento entre entrenadores", () => {
  it("Andrés no ve ni confirma datos de Sofía", () => {
    const rosa = named(SOFIA, "Rosa");
    const pay = svc.submitManualSinpe(rosa.client.accessToken, "REF123456");
    expect(svc.listAwaitingConfirmation(ANDRES).some((p) => p.id === pay.id)).toBe(false);
    expect(() => svc.confirmManualPayment(ANDRES, pay.id)).toThrow();
    expect(() => svc.rejectManualPayment(ANDRES, pay.id)).toThrow();
    expect(svc.getClient(ANDRES, rosa.client.id)).toBeNull();
    expect(svc.listPayments(ANDRES, rosa.client.id)).toEqual([]);
    expect(() => svc.sendReminderNow(ANDRES, rosa.client.id)).toThrow();
    expect(svc.listClients(ANDRES).some((c) => c.client.trainerId !== ANDRES)).toBe(false);
    expect(svc.confirmManualPayment(SOFIA, pay.id).status).toBe("paid");
  });
});

describe("SINPE manual", () => {
  it("confirmar extiende cobertura y suma al total", () => {
    const gabriel = named(ANDRES, "Gabriel");
    const pending = svc.listAwaitingConfirmation(ANDRES)[0];
    const month = svc.today().slice(0, 7);
    const before = svc.monthTotal(ANDRES, month);
    svc.confirmManualPayment(ANDRES, pending.id);
    expect(svc.getClient(ANDRES, gabriel.client.id)!.status).toBe("al_dia");
    expect(svc.monthTotal(ANDRES, month)).toBe(before + pending.amountCRC);
    expect(() => svc.confirmManualPayment(ANDRES, pending.id)).toThrow();
  });
  it("rechaza referencia inválida o repetida", () => {
    const token = named(ANDRES, "Fernanda").client.accessToken;
    expect(() => svc.submitManualSinpe(token, "123")).toThrow(/referencia/);
    expect(() => svc.submitManualSinpe(token, "SINPE48213977")).toThrow(/ya fue usada/);
    expect(svc.submitManualSinpe(token, "NUEVA12345").status).toBe("pending_confirmation");
  });
});

describe("recordatorios y cron", () => {
  it("manda lo que toca una sola vez por día", async () => {
    const first = await svc.runDailyJob();
    // Seed: Esteban (+3) upcoming, Hugo (1 sesión) upcoming, Rosa de Sofía (-3) overdue.
    expect(first.remindersSent).toBe(3);
    const second = await svc.runDailyJob();
    expect(second.remindersSent).toBe(0);
    const outbox = svc.listOutbox();
    expect(outbox).toHaveLength(3);
    expect(outbox.every((r) => r.automatic && r.body.includes("/c/?token="))).toBe(true);
  });

  it("recordatorio manual: uno por día; al día no aplica", () => {
    const fer = named(ANDRES, "Fernanda");
    const r = svc.sendReminderNow(ANDRES, fer.client.id);
    expect(r).toMatchObject({ kind: "overdue", automatic: false, to: fer.client.whatsapp });
    expect(r.body).toContain("Fernanda");
    expect(() => svc.sendReminderNow(ANDRES, fer.client.id)).toThrow(/hoy/);
    expect(() => svc.sendReminderNow(ANDRES, named(ANDRES, "Ana").client.id)).toThrow(/al día/);
  });

  it("tope de 3 automáticos por periodo, que se reinicia al confirmar un pago", async () => {
    const fer = named(ANDRES, "Fernanda"); // vencida hace 4 días
    const sent = async () => {
      const before = svc.listOutbox().filter((r) => r.clientId === fer.client.id).length;
      await svc.runDailyJob();
      return svc.listOutbox().filter((r) => r.clientId === fer.client.id).length - before;
    };
    // Hoy tiene 4 días de atraso; en 3 días más serán 7 (toca).
    const results: number[] = [];
    results.push(await sent()); // 4 días: no
    svc.advanceDemoClock(3);
    results.push(await sent()); // 7 días: sí (1)
    expect(results).toEqual([0, 1]);
    // Forzar 3 automáticos en el periodo y comprobar tope
    for (const kind of ["upcoming", "due_today"] as const) {
      db().reminders.push({ id: kind, trainerId: ANDRES, clientId: fer.client.id, kind, to: "+506", body: "", sentOn: "2020-01-01", providerMessageId: "x", automatic: true, period: 0 });
    }
    svc.advanceDemoClock(0);
    expect(await sent()).toBe(0); // ya hay 3 en el periodo (aunque hoy ya se mandó)
    // Confirmar un pago reinicia el periodo
    const p = svc.submitManualSinpe(fer.client.accessToken, "RESET123456");
    svc.confirmManualPayment(ANDRES, p.id);
    expect(db().periods[fer.client.id]).toBe(1);
  });

  it("vencidos primero en pendientes", () => {
    const pending = svc.listPending(ANDRES);
    expect(pending[0].status).toBe("vencido");
    expect(pending[0].daysOverdue).toBeGreaterThanOrEqual(pending[1].daysOverdue ?? 0);
    expect(pending.at(-1)!.status).toBe("por_vencer");
  });
});

describe("reportes y reloj", () => {
  it("CSV del mes con encabezado y filas de pagos pagados", () => {
    const month = svc.today().slice(0, 7);
    const csv = svc.monthlyReportCsv(ANDRES, month);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("Fecha,Cliente");
    expect(lines.length).toBe(1 + 5);
    expect(() => svc.monthlyReportCsv(ANDRES, "2026-13")).toThrow();
    expect(svc.monthlyReportCsv(ANDRES, "1999-01").trim().split("\r\n")).toHaveLength(1);
  });
  it("avanzar el reloj cambia hoy y estados", () => {
    const t = svc.today();
    expect(svc.advanceDemoClock(1)).toBe(addDays(t, 1));
    svc.resetDemo();
    expect(svc.today()).toBe(t);
  });
  it("recordSession descuenta y se detiene en 0", () => {
    const hugo = named(ANDRES, "Hugo");
    expect(svc.recordSession(ANDRES, hugo.client.id).sessionsRemaining).toBe(0);
    expect(() => svc.recordSession(ANDRES, hugo.client.id)).toThrow();
  });
});

describe("sin pago doble", () => {
  it("con pendiente no hay métodos y el servidor lo impone", async () => {
    const token = named(ANDRES, "Gabriel").client.accessToken;
    const view = svc.getClientPortal(token)!;
    expect(view.availableMethods).toEqual([]);
    expect(view.pendingPayment?.status).toBe("pending_confirmation");
    await expect(svc.startGatewayCheckout(token, "card")).rejects.toThrow(/pago por confirmar/);
    expect(() => svc.submitManualSinpe(token, "OTRA123456")).toThrow(/esperando confirmación/);
  });
  it("al rechazar vuelven los métodos", () => {
    const gabriel = named(ANDRES, "Gabriel");
    const pending = svc.listAwaitingConfirmation(ANDRES).find((p) => p.clientId === gabriel.client.id)!;
    svc.rejectManualPayment(ANDRES, pending.id);
    const view = svc.getClientPortal(gabriel.client.accessToken)!;
    expect(view.pendingPayment).toBeNull();
    expect(view.availableMethods.length).toBeGreaterThan(0);
  });
  it("al confirmar vuelven los métodos", () => {
    const gabriel = named(ANDRES, "Gabriel");
    const pending = svc.listAwaitingConfirmation(ANDRES).find((p) => p.clientId === gabriel.client.id)!;
    svc.confirmManualPayment(ANDRES, pending.id);
    const view = svc.getClientPortal(gabriel.client.accessToken)!;
    expect(view.pendingPayment).toBeNull();
    expect(view.availableMethods.length).toBeGreaterThan(0);
  });
});

describe("v3: agenda, tendencias y portal", () => {
  afterEach(() => vi.useRealTimers());

  it("Andrés tiene al menos 3 sesiones ordenadas cualquier día de la semana", () => {
    for (let i = 0; i < 8; i++) {
      const agenda = svc.listTodayAgenda(ANDRES);
      expect(agenda.length).toBeGreaterThanOrEqual(3);
      const starts = agenda.map((a) => a.slot.start);
      expect(starts).toEqual([...starts].sort());
      for (const item of agenda) {
        expect(item.slot.trainerId).toBe(ANDRES);
        expect(item.end > item.slot.start).toBe(true);
      }
      svc.advanceDemoClock(1);
    }
  });

  it("la agenda de Sofía no incluye clientes de Andrés", () => {
    for (let i = 0; i < 7; i++) {
      for (const item of svc.listTodayAgenda(SOFIA)) expect(item.client.trainerId).toBe(SOFIA);
      svc.advanceDemoClock(1);
    }
  });

  it("timing past / now / upcoming según la hora de Costa Rica", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Lunes 21 dic 2026, 07:45 en CR (13:45 UTC): Ana 06:00 pasó, Carlos 07:30 en curso, Daniela 17:30 próxima.
    vi.setSystemTime(new Date("2026-12-21T13:45:00Z"));
    svc.resetDemo();
    const timing = Object.fromEntries(svc.listTodayAgenda(ANDRES).map((a) => [a.client.name.split(" ")[0], a.timing]));
    expect(timing).toMatchObject({ Ana: "past", Carlos: "now", Daniela: "upcoming" });
    expect(svc.listTodayAgenda(ANDRES).find((a) => a.client.name.startsWith("Carlos"))!.end).toBe("08:30");
  });

  it("listMonthTotals: N meses en orden y el actual al final", () => {
    const totals = svc.listMonthTotals(ANDRES, 6);
    expect(totals).toHaveLength(6);
    const months = totals.map((t) => t.month);
    expect(months).toEqual([...months].sort());
    expect(months[5]).toBe(svc.today().slice(0, 7));
    expect(totals[5].totalCRC).toBe(svc.monthTotal(ANDRES, months[5]));
    expect(totals[5].totalCRC).toBeGreaterThan(0);
    expect(totals[0].totalCRC).toBeGreaterThanOrEqual(170000);
    expect(totals[4].totalCRC).toBeGreaterThan(totals[0].totalCRC);
    expect(svc.listMonthTotals(SOFIA, 1)).toHaveLength(1);
    expect(() => svc.listMonthTotals(ANDRES, 0)).toThrow();
  });

  it("changePct compara día 1 a hoy contra el mismo tramo del mes anterior", () => {
    const sum = svc.getDashboardSummary(ANDRES);
    const t = svc.today();
    const inRange = (from: string, to: string) =>
      svc
        .listPayments(ANDRES)
        .filter((p) => p.status === "paid" && p.confirmedAt && crDate(p.confirmedAt) >= from && crDate(p.confirmedAt) <= to)
        .reduce((a, p) => a + p.amountCRC, 0);
    const prev = previousMonthRange(t);
    const expected = changePct(inRange(`${t.slice(0, 7)}-01`, t), inRange(prev.from, prev.to));
    expect(sum.changePct).toBe(expected);
    expect(sum.monthTotalCRC).toBe(svc.monthTotal(ANDRES, t.slice(0, 7)));
    expect(sum.activeClients).toBe(7);
    expect(sum.overdueCRC).toBeGreaterThan(0);
    expect(sum.collectionRatePct).toBeGreaterThan(0);
  });

  it("changePct es null si el mes anterior no tiene cobros", () => {
    db().payments = db().payments.filter((p) => p.trainerId !== ANDRES || p.confirmedAt === null || p.confirmedAt.slice(0, 7) >= svc.today().slice(0, 7));
    expect(svc.getDashboardSummary(ANDRES).changePct).toBeNull();
    expect(svc.getDashboardSummary(ANDRES).previousMonthTotalCRC).toBe(0);
  });

  it("mes anterior más corto: el 30 de marzo compara con febrero completo", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-30T18:00:00Z"));
    svc.resetDemo();
    const s = svc.getDashboardSummary(ANDRES);
    expect(s.previousMonthTotalCRC).toBe(svc.monthTotal(ANDRES, "2027-02"));
    expect(s.changePct).not.toBeNull();
  });

  it("nextPaymentDate: mensual = paidThrough + 1, sesiones = null, nunca pagó = hoy", () => {
    const ana = named(ANDRES, "Ana");
    expect(svc.getClientPortal(ana.client.accessToken)!.nextPaymentDate).toBe(addDays(ana.client.paidThrough!, 1));
    expect(svc.getClientPortal(named(ANDRES, "Hugo").client.accessToken)!.nextPaymentDate).toBeNull();
    const plan = svc.listPlans(ANDRES)[0];
    const nuevo = svc.createClient(ANDRES, { name: "Nuevo Cliente", whatsapp: "8888-0000", planId: plan.id, preferredMethod: "card" });
    const portal = svc.getClientPortal(nuevo.accessToken)!;
    expect(portal.nextPaymentDate).toBe(svc.today());
    expect(portal.nextSession).toBeNull();
    expect(svc.getClientSettings(nuevo.accessToken)).toMatchObject({ paymentReminders: true, sessionReminders: true, preferredMethod: "card" });
  });

  it("nextSession: el próximo horario desde ahora", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Lunes 21 dic 2026 07:45 CR. Ana: lun 06:00 (ya empezó) → miércoles 07:30.
    vi.setSystemTime(new Date("2026-12-21T13:45:00Z"));
    svc.resetDemo();
    const ana = named(ANDRES, "Ana");
    expect(svc.getClientPortal(ana.client.accessToken)!.nextSession).toMatchObject({ date: "2026-12-23", start: "07:30" });
    const daniela = named(ANDRES, "Daniela");
    expect(svc.getClientPortal(daniela.client.accessToken)!.nextSession).toMatchObject({ date: "2026-12-21", start: "17:30" });
  });

  it("updateClientSettings: rechaza tarjeta en plan gratis y actualiza el cliente en plan pagado", () => {
    const marta = named(SOFIA, "Marta").client.accessToken;
    expect(() => svc.updateClientSettings(marta, { preferredMethod: "card" })).toThrow();
    expect(svc.updateClientSettings(marta, { sessionReminders: false }).sessionReminders).toBe(false);
    const ana = named(ANDRES, "Ana").client;
    const res = svc.updateClientSettings(ana.accessToken, { preferredMethod: "sinpe_manual" });
    expect(res.preferredMethod).toBe("sinpe_manual");
    expect(named(ANDRES, "Ana").client.preferredMethod).toBe("sinpe_manual");
    expect(() => svc.getClientSettings("token-malo")).toThrow();
  });

  it("rutinas y medidas semilla, con progreso creíble", () => {
    for (const c of svc.listDemoClients()) {
      expect(svc.listRoutines(c.accessToken).length).toBeGreaterThanOrEqual(2);
      const m = svc.listMeasurements(c.accessToken);
      expect(m.length).toBeGreaterThanOrEqual(5);
      expect(m[0].weightKg).toBeGreaterThan(m[m.length - 1].weightKg);
      expect(m.map((x) => x.date)).toEqual(m.map((x) => x.date).sort());
    }
    expect(svc.listDemoClients()).toHaveLength(10);
  });

  it("cliente activo: valida el token", () => {
    expect(() => svc.setActiveClientToken("nope")).toThrow();
    expect(svc.getActiveClientToken()).toBeNull();
  });
});

describe("biblioteca de ejercicios v4", () => {
  const ids = new Set<string>();
  it("tiene 104 ejercicios válidos con ids únicos", () => {
    const all = svc.listExerciseLibrary();
    expect(all).toHaveLength(104);
    for (const e of all) {
      ids.add(e.id);
      expect(MUSCLE_GROUPS).toContain(e.muscle);
      for (const m of e.secondaryMuscles) {
        expect(MUSCLE_GROUPS).toContain(m);
        expect(m).not.toBe(e.muscle);
      }
      expect(e.nameEs && e.nameEn && e.equipment).toBeTruthy();
      expect(e.instructions.length).toBeGreaterThanOrEqual(1);
      expect(e.instructions.length).toBeLessThanOrEqual(6);
    }
    expect(ids.size).toBe(104);
  });

  it("busca sin acentos ni mayúsculas, en español e inglés, y filtra", () => {
    expect(svc.listExerciseLibrary({ query: "sentadilla" }).length).toBeGreaterThan(0);
    expect(svc.listExerciseLibrary({ query: "SQUAT" }).length).toBeGreaterThan(0);
    const bic = svc.listExerciseLibrary({ query: "biceps" });
    expect(bic.length).toBeGreaterThan(0);
    expect(svc.listExerciseLibrary({ muscle: "Bíceps" }).every((e) => e.muscle === "Bíceps")).toBe(true);
    expect(svc.listExerciseLibrary({ equipment: "Barra" }).every((e) => e.equipment === "Barra")).toBe(true);
    expect(svc.listExerciseLibrary({ query: "zzzz" })).toEqual([]);
    expect(svc.listEquipmentOptions()).toContain("Mancuernas");
    expect(svc.getLibraryExercise("Plank")?.nameEs).toBe("Plancha");
    expect(svc.getLibraryExercise("nope")).toBeNull();
  });

  it("ordena por nombre en español", () => {
    const names = svc.listExerciseLibrary().map((e) => e.nameEs);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "es")));
  });
});

describe("rutinas asignadas v4", () => {
  const ex = (over: Partial<RoutineExerciseInput> = {}): RoutineExerciseInput => ({
    exerciseId: "Barbell_Squat",
    sets: 4,
    reps: "8-12",
    restSec: 60,
    note: "Con control",
    ...over,
  });
  const input = (over: Partial<RoutineInput> = {}): RoutineInput => ({ name: "Día A", weekdays: [1, 4], exercises: [ex()], ...over });
  const ana = () => named(ANDRES, "Ana").client;

  it("asigna una rutina y el cliente la ve primero", () => {
    const before = svc.listRoutines(ana().accessToken).length;
    const r = svc.assignRoutine(ANDRES, ana().id, input({ exercises: [ex(), ex({ exerciseId: "Plank", sets: 3, reps: "45 s", restSec: null, note: null })] }));
    expect(r.exercises[0]).toMatchObject({ exerciseId: "Barbell_Squat", name: "Sentadilla con barra", prescription: "4 × 8-12 · 60 s descanso", note: "Con control" });
    expect(r.exercises[1]).toMatchObject({ name: "Plancha", prescription: "3 × 45 s", note: null });
    const list = svc.listRoutines(ana().accessToken);
    expect(list).toHaveLength(before + 1);
    expect(list[0].id).toBe(r.id);
    expect(svc.listClientRoutines(ANDRES, ana().id)[0].id).toBe(r.id);
  });

  it("valida cada campo con mensajes en español", () => {
    const id = ana().id;
    const bad = (i: RoutineInput) => expect(() => svc.assignRoutine(ANDRES, id, i)).toThrow(/[a-záéíóú]/i);
    expect(() => svc.assignRoutine(ANDRES, "nadie", input())).toThrow("Cliente no encontrado.");
    bad(input({ name: "   " }));
    bad(input({ name: "x".repeat(61) }));
    bad(input({ exercises: [] }));
    bad(input({ exercises: Array.from({ length: 21 }, () => ex()) }));
    bad(input({ exercises: [ex({ exerciseId: "NoExiste" })] }));
    bad(input({ exercises: [ex({ sets: 0 })] }));
    bad(input({ exercises: [ex({ sets: 11 })] }));
    bad(input({ exercises: [ex({ reps: "" })] }));
    bad(input({ exercises: [ex({ reps: "1234567890123" })] }));
    bad(input({ exercises: [ex({ restSec: -1 })] }));
    bad(input({ exercises: [ex({ restSec: 601 })] }));
    bad(input({ weekdays: [1, 1] }));
    // límites válidos
    expect(() => svc.assignRoutine(ANDRES, id, input({ name: "x".repeat(60), exercises: Array.from({ length: 20 }, () => ex({ sets: 10, restSec: 0 })) }))).not.toThrow();
    expect(svc.assignRoutine(ANDRES, id, input({ exercises: [ex({ restSec: 0 })] })).exercises[0].prescription).toBe("4 × 8-12");
  });

  it("aísla por entrenador", () => {
    const sofiaClient = svc.listClients(SOFIA)[0].client;
    expect(() => svc.assignRoutine(ANDRES, sofiaClient.id, input())).toThrow();
    expect(svc.listClientRoutines(ANDRES, sofiaClient.id)).toEqual([]);
    const sofiaRoutine = svc.listClientRoutines(SOFIA, sofiaClient.id)[0];
    expect(sofiaRoutine).toBeDefined();
    expect(() => svc.updateRoutine(ANDRES, sofiaRoutine.id, input())).toThrow();
    expect(() => svc.deleteRoutine(ANDRES, sofiaRoutine.id)).toThrow();
    expect(svc.getRoutineInput(ANDRES, sofiaRoutine.id)).toBeNull();
    expect(svc.listClientRoutines(SOFIA, sofiaClient.id).some((r) => r.id === sofiaRoutine.id)).toBe(true);
  });

  it("actualiza y elimina", () => {
    const r = svc.assignRoutine(ANDRES, ana().id, input());
    const u = svc.updateRoutine(ANDRES, r.id, input({ name: "Nuevo", weekdays: [], exercises: [ex({ exerciseId: "Pushups", sets: 5, reps: "AMRAP", restSec: null })] }));
    expect(u).toMatchObject({ id: r.id, name: "Nuevo", weekdays: [] });
    expect(u.exercises[0]).toMatchObject({ name: "Flexiones de pecho", prescription: "5 × AMRAP" });
    expect(() => svc.updateRoutine(ANDRES, r.id, input({ exercises: [] }))).toThrow();
    svc.deleteRoutine(ANDRES, r.id);
    expect(svc.listClientRoutines(ANDRES, ana().id).some((x) => x.id === r.id)).toBe(false);
    expect(svc.getRoutineInput(ANDRES, r.id)).toBeNull();
  });

  it("getRoutineInput devuelve lo mismo que se asignó (ida y vuelta) y funciona con la semilla", () => {
    const i = input({ exercises: [ex(), ex({ exerciseId: "Plank", sets: 3, reps: "45 s", restSec: null, note: null })] });
    const r = svc.assignRoutine(ANDRES, ana().id, i);
    expect(svc.getRoutineInput(ANDRES, r.id)).toEqual(i);
    const seeded = svc.listClientRoutines(ANDRES, named(ANDRES, "Carlos").client.id)[0];
    const si = svc.getRoutineInput(ANDRES, seeded.id)!;
    expect(si.exercises).toHaveLength(seeded.exercises.length);
    expect(() => svc.updateRoutine(ANDRES, seeded.id, si)).not.toThrow();
  });
});

describe("v5: videos de YouTube", () => {
  const ID = "dQw4w9WgXcQ";
  const ID2 = "9bZkp7q19f0";

  it("parseYouTubeId acepta las formas habituales", () => {
    const ok = [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/watch?v=${ID}&t=30s`,
      `https://youtu.be/${ID}?si=abcDEF123`,
      `youtube.com/watch?v=${ID}`,
      `youtu.be/${ID}`,
      `  https://youtu.be/${ID}  `,
    ];
    for (const u of ok) expect(parseYouTubeId(u), u).toBe(ID);
  });

  it("parseYouTubeId rechaza lo que no es YouTube válido", () => {
    const bad = [
      `https://vimeo.com/${ID}`,
      "https://www.youtube.com/",
      "https://www.youtube.com/watch",
      "https://www.youtube.com/watch?v=abcdefghij",
      "https://youtu.be/abcdefghij",
      "hola mundo",
      "",
      `javascript:alert("${ID}")`,
    ];
    for (const u of bad) expect(parseYouTubeId(u), u).toBeNull();
    expect(youTubeEmbedUrl(ID)).toContain(`youtube-nocookie.com/embed/${ID}`);
  });

  it("el override del coach gana al precargado y quitarlo vuelve al precargado", () => {
    const pre = svc.getLibraryExercise("Plank")?.video ?? null;
    expect(svc.getExerciseVideo(ANDRES, "Plank")).toEqual(pre);
    const v = svc.setExerciseVideo(ANDRES, "Plank", `https://youtu.be/${ID}`);
    expect(v).toEqual({ youtubeId: ID, title: null, channel: "Agregado por el coach", source: "coach" });
    expect(svc.getExerciseVideo(ANDRES, "Plank")).toEqual(v);
    expect(svc.setExerciseVideo(ANDRES, "Plank", null)).toEqual(pre);
    expect(svc.getExerciseVideo(ANDRES, "Plank")).toEqual(pre);
    svc.setExerciseVideo(ANDRES, "Plank", `https://youtu.be/${ID}`);
    svc.setExerciseVideo(ANDRES, "Plank", "");
    expect(svc.getExerciseVideo(ANDRES, "Plank")).toEqual(pre);
  });

  it("link inválido lanza error en español y no cambia nada", () => {
    expect(() => svc.setExerciseVideo(ANDRES, "Plank", "https://vimeo.com/123")).toThrow("Ese link no es de YouTube");
    expect(svc.getExerciseVideo(ANDRES, "Plank")?.source).not.toBe("coach");
  });

  it("el cliente ve el video de SU coach y Sofía no afecta a Andrés", () => {
    const ana = named(ANDRES, "Ana").client;
    const sofiaClient = svc.listClients(SOFIA)[0].client;
    svc.setExerciseVideo(ANDRES, "Plank", `https://youtu.be/${ID}`);
    svc.setExerciseVideo(SOFIA, "Plank", `https://youtu.be/${ID2}`);
    expect(svc.getExerciseVideoForClient(ana.accessToken, "Plank")?.youtubeId).toBe(ID);
    expect(svc.getExerciseVideoForClient(sofiaClient.accessToken, "Plank")?.youtubeId).toBe(ID2);
    svc.setExerciseVideo(SOFIA, "Plank", null);
    expect(svc.getExerciseVideo(ANDRES, "Plank")?.youtubeId).toBe(ID);
    expect(() => svc.getExerciseVideoForClient("token-falso", "Plank")).toThrow();
  });
});
