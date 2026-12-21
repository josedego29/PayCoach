import type { Metadata } from "next";
import { Agendar } from "./agendar";

export const metadata: Metadata = { title: "Agendar sesión" };

export default function Page() {
  return <Agendar />;
}
