import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/useDemo";
import { Agenda } from "./agenda";

export const metadata: Metadata = { title: "Agenda" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Agenda />
    </Suspense>
  );
}
