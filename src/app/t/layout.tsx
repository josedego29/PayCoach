import { AppShell } from "@/components/AppShell";

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  return <AppShell theme="coach">{children}</AppShell>;
}
