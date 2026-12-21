import { AppShell } from "@/components/AppShell";
import { ClientTheme } from "./_components/client-theme";

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell theme="cliente">
      <ClientTheme />
      {children}
    </AppShell>
  );
}
