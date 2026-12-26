import { afterEach, describe, expect, it, vi } from "vitest";
import * as svc from "@/lib/services";

const T = "trainer_andres";
// 21–27 dic 2026 (lunes a domingo), a las 5:30 y a las 12:00 y 20:00 de Costa Rica (UTC-6).
const DAYS = ["21", "22", "23", "24", "25", "26", "27"];
const HOURS = ["11:30", "18:00", "02:00"];

afterEach(() => vi.useRealTimers());

describe("la semilla es coherente cualquier día y hora en que se abra la demo", () => {
  for (const d of DAYS)
    for (const h of HOURS) {
      it(`dic ${d} ${h} UTC`, () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(`2026-12-${d}T${h}:00Z`));
        svc.resetDemo();
        expect(() => svc.getDashboard(T)).not.toThrow();
        const agenda = svc.listAgenda(T, svc.today(), 31);
        const keys = agenda.filter((e) => e.session.attendance !== "no_asistio").map((e) => `${e.session.date} ${e.session.start}`);
        expect(new Set(keys).size).toBe(keys.length);
        const clients = svc.listClients(T);
        const val = clients.find((c) => c.client.name.startsWith("Valeria"))!;
        const home = svc.getClientHome(val.client.accessToken)!;
        expect(svc.getRescheduleAllowance(val.client.accessToken)!.cutoffHours).toBe(12);
        for (const s of home.sessions) expect(s.routineName ?? "", `sesión ${s.session.date}`).not.toBe("");
        expect(svc.listNotifications(T).some((n) => n.kind === "horario_fijo")).toBe(true);
        for (const c of clients) {
          const pkg = svc.getClientPackage(c.client.accessToken);
          if (!pkg?.pkg) continue;
          const mine = agenda.filter((e) => e.session.clientId === c.client.id && e.session.attendance === "sin_marcar");
          expect(mine.length, c.client.name).toBeLessThanOrEqual(pkg.pkg.sessions);
        }
      });
    }
});
