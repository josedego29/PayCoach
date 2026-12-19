import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { RoutineEditorPage } from "./editor";

export const metadata: Metadata = { title: "Rutina" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <RoutineEditorPage />
    </Suspense>
  );
}
