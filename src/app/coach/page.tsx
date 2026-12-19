import type { Metadata } from "next";
import { CoachChooser } from "./chooser";

export const metadata: Metadata = { title: "Soy coach" };

export default function Page() {
  return <CoachChooser />;
}
