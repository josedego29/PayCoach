import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Agendar } from "./agendar";

export const metadata: Metadata = { title: "Agendar sesión" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Agendar />
    </Suspense>
  );
}
