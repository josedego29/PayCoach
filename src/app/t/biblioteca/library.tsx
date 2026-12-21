"use client";

import { ExerciseLibrary } from "@/components/ExerciseLibrary";
import { Skeleton, useTrainerId } from "@/components/useDemo";

export function LibraryPage() {
  const { mounted, trainerId } = useTrainerId();
  if (!mounted || !trainerId) return <Skeleton />;
  return <ExerciseLibrary trainerId={trainerId} mode="browse" backHref="/t/ajustes/" backLabel="Ajustes" />;
}
