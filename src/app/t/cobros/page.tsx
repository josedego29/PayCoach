import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Collections } from "./cobros";

export const metadata: Metadata = { title: "Cobros" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Collections />
    </Suspense>
  );
}
