import type { Metadata } from "next";
import { Paquete } from "./paquete";

export const metadata: Metadata = { title: "Tu paquete" };

export default function Page() {
  return <Paquete />;
}
