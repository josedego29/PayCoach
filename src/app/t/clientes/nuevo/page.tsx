import type { Metadata } from "next";
import { NewClientForm } from "./form";

export const metadata: Metadata = { title: "Nuevo cliente" };

export default function Page() {
  return <NewClientForm />;
}
