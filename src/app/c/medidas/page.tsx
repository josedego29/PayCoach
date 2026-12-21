import type { Metadata } from "next";
import { Medidas } from "./medidas";

export const metadata: Metadata = { title: "Medidas" };

export default function Page() {
  return <Medidas />;
}
