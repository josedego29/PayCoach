import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { ClientPortal } from "./portal";

export const metadata: Metadata = { title: "Tu plan" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <ClientPortal />
    </Suspense>
  );
}
