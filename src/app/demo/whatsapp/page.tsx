import type { Metadata } from "next";
import { WhatsAppInbox } from "./inbox";

export const metadata: Metadata = { title: "WhatsApp simulado" };

export default function WhatsAppPage() {
  return <WhatsAppInbox />;
}
