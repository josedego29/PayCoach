import type { Metadata } from "next";
import { ClientChooser } from "./chooser";

export const metadata: Metadata = { title: "Soy cliente" };

export default function Page() {
  return <ClientChooser />;
}
