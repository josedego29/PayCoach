import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Inicio } from "./inicio";

export const metadata: Metadata = { title: "Inicio" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Inicio />
    </Suspense>
  );
}
