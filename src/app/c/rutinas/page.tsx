import type { Metadata } from "next";
import { Rutinas } from "./rutinas";

export const metadata: Metadata = { title: "Rutinas" };

export default function Page() {
  return <Rutinas />;
}
