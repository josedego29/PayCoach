import type { Metadata } from "next";
import { FixedTimes } from "./fixed-times";

export const metadata: Metadata = { title: "Horarios fijos" };

export default function Page() {
  return <FixedTimes />;
}
