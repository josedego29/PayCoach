// Biblioteca de ejercicios (subconjunto de free-exercise-db, dominio público, traducido).
// Solo datos y búsqueda; la UI accede por services.ts.

import type { LibraryExercise, MuscleGroup } from "@/lib/domain/types";
import data from "./exercises.json";

// `video` puede faltar en el JSON: se normaliza a null.
const ALL: LibraryExercise[] = (data as unknown as (Omit<LibraryExercise, "video"> & { video?: LibraryExercise["video"] })[]).map(
  (x) => ({ ...x, video: x.video ?? null }),
);

/** Minúsculas y sin acentos. */
export function normalizeText(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

const SORTED: LibraryExercise[] = [...ALL].sort((a, b) => a.nameEs.localeCompare(b.nameEs, "es"));
const BY_ID = new Map(SORTED.map((e) => [e.id, e]));
const SEARCH = new Map(SORTED.map((e) => [e.id, normalizeText(`${e.nameEs} ${e.nameEn}`)]));

export interface LibraryFilter {
  query?: string;
  muscle?: MuscleGroup;
  equipment?: string;
}

export function searchLibrary(filter: LibraryFilter = {}): LibraryExercise[] {
  const q = normalizeText(filter.query ?? "");
  return SORTED.filter(
    (e) =>
      (!filter.muscle || e.muscle === filter.muscle) &&
      (!filter.equipment || e.equipment === filter.equipment) &&
      (!q || SEARCH.get(e.id)!.includes(q)),
  );
}

export function findExercise(id: string): LibraryExercise | null {
  return BY_ID.get(id) ?? null;
}

export function equipmentOptions(): string[] {
  return [...new Set(SORTED.map((e) => e.equipment))].sort((a, b) => a.localeCompare(b, "es"));
}
