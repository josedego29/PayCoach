"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { startGatewayCheckout, submitManualSinpe } from "@/lib/services";
import type { ActionState } from "@/components/ActionForm";
import { errorMessage } from "../../_lib/session";

export async function submitSinpeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const token = String(fd.get("token") ?? "");
  const reference = String(fd.get("reference") ?? "").trim();
  try {
    submitManualSinpe(token, reference);
  } catch (e) {
    return { error: errorMessage(e), values: { reference } };
  }
  revalidatePath(`/c/${token}`);
  revalidatePath("/t", "layout");
  return { ok: "Tu entrenador va a confirmar el pago." };
}

export async function startCheckoutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const token = String(fd.get("token") ?? "");
  const method = fd.get("method") === "sinpe" ? "sinpe" : "card";
  let url: string;
  try {
    url = (await startGatewayCheckout(token, method)).checkoutUrl;
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect(url);
}
