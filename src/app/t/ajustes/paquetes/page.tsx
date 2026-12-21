import type { Metadata } from "next";
import { Packages } from "./packages";

export const metadata: Metadata = { title: "Paquetes" };

export default function Page() {
  return <Packages />;
}
