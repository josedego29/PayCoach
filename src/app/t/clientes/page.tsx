import type { Metadata } from "next";
import { ClientList } from "./list";

export const metadata: Metadata = { title: "Clientes" };

export default function ClientsPage() {
  return <ClientList />;
}
