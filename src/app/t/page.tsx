import type { Metadata } from "next";
import { Panel } from "./panel";

export const metadata: Metadata = { title: "Panel" };

export default function Page() {
  return <Panel />;
}
