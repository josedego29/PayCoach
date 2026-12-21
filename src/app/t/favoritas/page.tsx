import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Favorites } from "./favorites";

export const metadata: Metadata = { title: "Rutinas favoritas" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Favorites />
    </Suspense>
  );
}
