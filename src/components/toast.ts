export type ToastTone = "success" | "info";
export type ToastItem = { id: number; text: string; tone: ToastTone };

let current: ToastItem | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

export function showToast(text: string, tone: ToastTone = "success"): void {
  current = { id: nextId++, text, tone };
  listeners.forEach((l) => l());
}

export function dismissToast(): void {
  current = null;
  listeners.forEach((l) => l());
}

export function subscribeToast(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function getToast(): ToastItem | null {
  return current;
}
