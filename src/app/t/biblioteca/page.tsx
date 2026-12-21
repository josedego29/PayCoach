import type { Metadata } from "next";
import { LibraryPage } from "./library";

export const metadata: Metadata = { title: "Biblioteca de ejercicios" };

export default function Page() {
  return <LibraryPage />;
}
