import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { MockCheckout } from "./checkout";

export const metadata: Metadata = { title: "Pasarela simulada" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <MockCheckout />
    </Suspense>
  );
}
