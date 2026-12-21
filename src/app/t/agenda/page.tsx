import type { Metadata } from "next";
import { Agenda } from "./agenda";

export const metadata: Metadata = { title: "Agenda" };

export default function Page() {
  return <Agenda />;
}
