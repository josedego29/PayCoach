import type { Metadata } from "next";
import { NewClient } from "./form";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default function NewClientPage() {
  return <NewClient />;
}
