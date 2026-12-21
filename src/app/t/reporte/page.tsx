import type { Metadata } from "next";
import { Report } from "./report";

export const metadata: Metadata = { title: "Reporte del mes" };

export default function Page() {
  return <Report />;
}
