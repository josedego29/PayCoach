import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESCHEDULE_CUTOFF_OPTIONS } from "@/lib/domain/types";
import * as svc from "@/lib/services";
import { db } from "@/lib/store/store";

const T = "trainer_andres";
/** Lunes 21/12/2026, 12:00 en Costa Rica. La sesión de Valeria es el jueves 24 a las 6:00. */
const NOW = new Date("2026-12-21T18:00:00Z");
const START = Date.parse("2026-12-24T06:00:00-06:00");
const HOUR = 3_600_000;
const NOTICE =
  "Ya no podés reagendar esta sesión: Andrés pide hacerlo con al menos 12 horas de anticipación. Escribile si tenés un imprevisto.";

const valeria = () => svc.listClients(T).find((x) => x.client.name.startsWith("Valeria"))!.client;
const token = () => valeria().accessToken;
const session = () => db().sessions.find((s) => s.clientId === valeria().id && s.date === "2026-12-24")!;
const can = () => svc.canRescheduleMySession(token(), session().id);
const move = () => svc.rescheduleMySession(token(), session().id, "2026-12-28", "09:00");
/** Pone "ahora" a `ms` antes del inicio de la sesión. */
const before = (ms: number) => vi.setSystemTime(new Date(START - ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  svc.resetDemo();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("límite para reagendar", () => {
  it("por defecto 12 horas; fuera del límite dice hasta cuándo y deja mover", () => {
    expect(svc.getTrainerSettings(T).rescheduleCutoffHours).toBe(12);
    expect(svc.getRescheduleAllowance(token())!.cutoffHours).toBe(12);
    expect(can()).toEqual({ ok: true, closesAt: new Date(START - 12 * HOUR).toISOString() });
    before(13 * HOUR);
    expect(move().session.date).toBe("2026-12-28");
  });

  it("justo en el borde todavía se puede; un instante después no", () => {
    before(12 * HOUR);
    expect(can().ok).toBe(true);
    before(12 * HOUR - 1000);
    expect(can().ok).toBe(false);
  });

  it("dentro del límite explica por qué, ofrece WhatsApp y no gasta cupo", () => {
    before(3 * HOUR);
    const result = can();
    expect(result).toMatchObject({ ok: false, reason: NOTICE });
    const url = new URL((result as { coachWhatsappUrl: string }).coachWhatsappUrl);
    expect(url.origin + url.pathname).toBe("https://wa.me/50688880000");
    expect(url.searchParams.get("text")).toBe("Hola Andrés, tengo un imprevisto con mi sesión del jue 24 a las 6:00 a. m.");
    expect(move).toThrow(NOTICE);
    expect(svc.getRescheduleAllowance(token())!.used).toBe(0);
    expect(session().date).toBe("2026-12-24");
  });

  it("en singular con 1 hora (estado fuera de las opciones)", () => {
    db().settings.rescheduleCutoffHours = 1;
    before(HOUR / 2);
    expect(move).toThrow("con al menos 1 hora de anticipación.");
  });

  it("sin límite (0) solo falla si ya empezó", () => {
    svc.setRescheduleCutoffHours(T, 0);
    before(60_000);
    expect(can()).toEqual({ ok: true, closesAt: new Date(START).toISOString() });
    before(0);
    expect(can()).toEqual({ ok: false, reason: "Esa sesión ya empezó, así que no se puede cambiar.", coachWhatsappUrl: null });
    expect(move).toThrow(/ya empezó/);
  });

  it("el coach puede mover sin límite", () => {
    before(HOUR);
    expect(svc.rescheduleSession(T, session().id, "2026-12-28", "09:00").session.date).toBe("2026-12-28");
  });

  it("también considera el cupo, que la sesión sea suya y que no esté marcada", () => {
    svc.setClientReschedulesPerMonth(T, 0);
    expect(can()).toMatchObject({ ok: false, reason: "Andrés no permite reagendar desde la app. Escribile para cambiar tu sesión." });
    const other = db().sessions.find((s) => s.clientId !== valeria().id)!.id;
    expect(svc.canRescheduleMySession(token(), other)).toEqual({ ok: false, reason: "No encontramos esa sesión.", coachWhatsappUrl: null });
    expect(svc.canRescheduleMySession("token-malo", session().id).ok).toBe(false);
    const marked = db().sessions.find((s) => s.clientId === valeria().id && s.attendance === "asistio")!.id;
    expect(svc.canRescheduleMySession(token(), marked)).toMatchObject({ ok: false, coachWhatsappUrl: null });
  });

  it("el coach elige entre las opciones; lo demás se rechaza", () => {
    for (const h of RESCHEDULE_CUTOFF_OPTIONS) expect(svc.setRescheduleCutoffHours(T, h).rescheduleCutoffHours).toBe(h);
    for (const bad of [-2, 1, 3, 12.5, 72, NaN]) {
      expect(() => svc.setRescheduleCutoffHours(T, bad)).toThrow(/opciones permitidas/);
      expect(() => svc.updateTrainerSettings(T, { rescheduleCutoffHours: bad })).toThrow(/opciones permitidas/);
    }
    expect(svc.updateTrainerSettings(T, { rescheduleCutoffHours: 24 }).rescheduleCutoffHours).toBe(24);
    expect(() => svc.setRescheduleCutoffHours("trainer_falso", 2)).toThrow();
  });
});
