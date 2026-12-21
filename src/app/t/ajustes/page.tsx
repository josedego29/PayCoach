import type { Metadata } from "next";
import { Settings } from "./settings";

export const metadata: Metadata = { title: "Ajustes" };

export default function Page() {
  return <Settings />;
}
