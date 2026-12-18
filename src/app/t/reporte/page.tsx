import type { Metadata } from "next";
import { Report } from "./report";

export const metadata: Metadata = { title: "Reporte" };

export default function ReportPage() {
  return <Report />;
}
