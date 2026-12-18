import { beforeEach, describe, expect, it, vi } from "vitest";
import { signPayload, getPaymentProvider } from "@/lib/payments/mock-gateway";
import { InvalidSignatureError, MOCK_SIGNATURE_HEADER, type WebhookEvent } from "@/lib/payments/types";
import { processWebhookEvent } from "@/lib/payments/webhook";
import { addDays } from "@/lib/domain/logic";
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

  it("JSON corrupto o versión distinta vuelve a la semilla", async () => {
    storage.setItem("paycoach-demo-v1", "{no es json");
    let s = await import("@/lib/services");
    expect(s.listClients(ANDRES)).toHaveLength(7);

    storage.setItem("paycoach-demo-v1", JSON.stringify({ v: 99, state: {} }));
    vi.resetModules();
    s = await import("@/lib/services");
    expect(s.listClients(ANDRES)).toHaveLength(7);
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
    expect(JSON.parse(storage.getItem("paycoach-demo-v1")!).state.clockOffsetDays).toBe(0);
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
