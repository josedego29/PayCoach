import type { Metadata } from "next";
import { Plans } from "./form";

export const metadata: Metadata = { title: "Planes" };

export default function PlansPage() {
  return <Plans />;
}
