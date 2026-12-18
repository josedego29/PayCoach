"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PaymentMethod, PlanKind } from "@/lib/domain/types";
import {
  confirmManualPayment,
  createClient,
  createPlan,
  recordSession,
  rejectManualPayment,
  sendReminderNow,
} from "@/lib/services";
import type { ActionState } from "@/components/ActionForm";
import { errorMessage, requireTrainer } from "../_lib/session";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function confirmPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  try {
    confirmManualPayment(t.id, str(fd, "paymentId"));
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/t", "layout");
  return { ok: "Pago confirmado." };
}

export async function rejectPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  try {
    rejectManualPayment(t.id, str(fd, "paymentId"));
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/t", "layout");
  return { ok: "Listo, lo marcamos como no recibido." };
}

export async function sendReminderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  try {
    sendReminderNow(t.id, str(fd, "clientId"));
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/t", "layout");
  revalidatePath("/demo/whatsapp");
  return { ok: "Recordatorio enviado." };
}

export async function recordSessionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  try {
    recordSession(t.id, str(fd, "clientId"));
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/t", "layout");
  return { ok: "Sesión descontada." };
}

export async function createClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  const values = {
    name: str(fd, "name"),
    whatsapp: str(fd, "whatsapp"),
    planId: str(fd, "planId"),
    preferredMethod: str(fd, "preferredMethod"),
  };
  let id: string;
  try {
    const c = createClient(t.id, {
      name: values.name,
      whatsapp: values.whatsapp,
      planId: values.planId,
      preferredMethod: values.preferredMethod as PaymentMethod,
    });
    id = c.id;
  } catch (e) {
    return { error: errorMessage(e), values };
  }
  revalidatePath("/t", "layout");
  redirect(`/t/clientes/${id}`);
}

export async function createPlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await requireTrainer();
  const values = {
    name: str(fd, "name"),
    kind: str(fd, "kind") || "monthly",
    priceCRC: str(fd, "priceCRC"),
    sessionCount: str(fd, "sessionCount"),
  };
  try {
    createPlan(t.id, {
      name: values.name,
      kind: values.kind as PlanKind,
      priceCRC: Number(values.priceCRC.replace(/[\s.,₡]/g, "")),
      sessionCount: values.kind === "sessions" ? Number(values.sessionCount) : null,
    });
  } catch (e) {
    return { error: errorMessage(e), values };
  }
  revalidatePath("/t", "layout");
  return { ok: "Plan creado.", values: { kind: "monthly" } };
}
