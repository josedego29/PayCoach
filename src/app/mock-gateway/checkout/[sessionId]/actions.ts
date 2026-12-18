"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { completeMockCheckout } from "@/lib/services";
import type { ActionState } from "@/components/ActionForm";
import { errorMessage } from "../../../_lib/session";

export async function completeCheckoutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const sessionId = String(fd.get("sessionId") ?? "");
  const outcome = fd.get("outcome") === "fail" ? "fail" : "succeed";
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  let target: string;
  try {
    const view = await completeMockCheckout(sessionId, outcome, `${proto}://${host}`);
    const sep = view.returnUrl.includes("?") ? "&" : "?";
    target = `${view.returnUrl}${sep}pago=${view.status === "completed" ? "ok" : "rechazado"}`;
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/t", "layout");
  redirect(target);
}
