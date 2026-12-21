import type { Metadata } from "next";
import { Plans } from "./plans";

export const metadata: Metadata = { title: "Rutinas" };

export default function Page() {
  return <Plans />;
}
