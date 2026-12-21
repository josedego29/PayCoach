import type { Metadata } from "next";
import { Messages } from "./messages";

export const metadata: Metadata = { title: "Mensajes" };

export default function Page() {
  return <Messages />;
}
