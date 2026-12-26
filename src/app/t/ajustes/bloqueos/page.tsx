import type { Metadata } from "next";
import { Blocks } from "./blocks";

export const metadata: Metadata = { title: "Días bloqueados" };

export default function Page() {
  return <Blocks />;
}
