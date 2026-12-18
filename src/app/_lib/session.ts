import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Trainer } from "@/lib/domain/types";
import { getTrainer } from "@/lib/services";

export const TRAINER_COOKIE = "demo_trainer";

export async function getActiveTrainer(): Promise<Trainer | null> {
  const id = (await cookies()).get(TRAINER_COOKIE)?.value;
  return id ? getTrainer(id) : null;
}

/** Entrenador activo o redirección a la portada. */
export async function requireTrainer(): Promise<Trainer> {
  const trainer = await getActiveTrainer();
  if (!trainer) redirect("/");
  return trainer;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Algo salió mal. Probá de nuevo.";
}
