import { showToast } from "./toast";
import type { ActionState } from "./ActionForm";

export function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Algo salió mal. Intentá de nuevo.";
}

/** Corre una mutación de services y la convierte en el estado que muestra la UI. */
export async function attempt(fn: () => unknown | Promise<unknown>, ok?: string): Promise<ActionState> {
  try {
    await fn();
    return ok ? { ok } : {};
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Corre una acción sincrónica de services y avisa con un toast (éxito o error). Devuelve true si salió bien. */
export function tryAction(fn: () => unknown, ok?: string): boolean {
  try {
    fn();
    if (ok) showToast(ok);
    return true;
  } catch (e) {
    showToast(errorMessage(e), "info");
    return false;
  }
}
