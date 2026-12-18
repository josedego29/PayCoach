"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { advanceDemoClock, listTrainers, resetDemo, runDailyJob } from "@/lib/services";
import { formatDate } from "@/lib/format";
import type { ActionState } from "@/components/ActionForm";
import { TRAINER_COOKIE, errorMessage } from "./_lib/session";

export async function selectTrainer(formData: FormData): Promise<void> {
  const id = String(formData.get("trainerId") ?? "");
  if (!listTrainers().some((t) => t.id === id)) redirect("/");
  (await cookies()).set(TRAINER_COOKIE, id, { path: "/", sameSite: "lax" });
  revalidatePath("/", "layout");
  redirect("/t");
}

export async function advanceDay(): Promise<void> {
  advanceDemoClock(1);
  revalidatePath("/", "layout");
}

export async function runCron(): Promise<ActionState> {
  try {
    const r = await runDailyJob();
    revalidatePath("/", "layout");
    return {
      ok: `Cron del ${formatDate(r.ranOn)}: ${r.remindersSent} recordatorio(s) enviado(s), ${r.skipped} omitido(s).`,
    };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function resetAll(): Promise<void> {
  resetDemo();
  revalidatePath("/", "layout");
  redirect("/");
}
