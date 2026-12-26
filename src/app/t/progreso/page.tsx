import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Progress } from "./progress";

export const metadata: Metadata = { title: "Progreso" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Progress />
    </Suspense>
  );
}
