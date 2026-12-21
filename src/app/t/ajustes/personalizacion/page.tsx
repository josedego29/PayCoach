import type { Metadata } from "next";
import { Personalization } from "./personalization";

export const metadata: Metadata = { title: "Personalización" };

export default function Page() {
  return <Personalization />;
}
