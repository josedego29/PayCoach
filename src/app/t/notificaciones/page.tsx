import type { Metadata } from "next";
import { Notifications } from "./notifications";

export const metadata: Metadata = { title: "Notificaciones" };

export default function Page() {
  return <Notifications />;
}
