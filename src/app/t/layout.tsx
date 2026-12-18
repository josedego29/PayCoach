"use client";

import Link from "next/link";
import { DemoBar } from "@/components/DemoBar";
import { Skeleton, useRequiredTrainer } from "@/components/useDemo";

const NAV = [
  { href: "/t/", label: "Panel" },
  { href: "/t/clientes/nuevo/", label: "Nuevo cliente" },
  { href: "/t/planes/", label: "Planes" },
  { href: "/t/reporte/", label: "Reporte" },
];

export default function TrainerLayout({ children }: { children: React.ReactNode }) {
  const { trainer } = useRequiredTrainer();
  return (
    <>
      <DemoBar />
      {trainer ? (
        <>
          <nav className="border-b border-slate-200 bg-white">
            <div className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-2">
              {NAV.map((n) => (
                <Link
                  prefetch={false}
                  key={n.href}
                  href={n.href}
                  className="whitespace-nowrap px-3 py-3 text-sm font-medium text-slate-700 hover:text-teal-800"
                >
                  {n.label}
                </Link>
              ))}
            </div>
          </nav>
          <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
        </>
      ) : (
        <main className="mx-auto w-full max-w-3xl flex-1">
          <Skeleton />
        </main>
      )}
    </>
  );
}
