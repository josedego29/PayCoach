import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { Toaster } from "@/components/Toaster";
import { BASE_PATH } from "@/lib/format";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "PayCoach", template: "%s · PayCoach" },
  description: "Cobros y recordatorios para entrenadores personales en Costa Rica (demo).",
  applicationName: "PayCoach",
  appleWebApp: { capable: true, title: "PayCoach", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192", type: "image/png" }],
    apple: [{ url: `${BASE_PATH}/apple-touch-icon.png`, sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0B1520",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="h-full bg-bg antialiased">
      <body className="flex min-h-full flex-col pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {children}
        <ServiceWorkerRegister />
        <Toaster />
      </body>
    </html>
  );
}
