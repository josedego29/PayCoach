import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { ClientDetail } from "./detail";

export const metadata: Metadata = { title: "Cliente" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <ClientDetail />
    </Suspense>
  );
}
