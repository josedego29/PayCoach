"use client";

import Link from "next/link";
import { DemoBar } from "@/components/DemoBar";
import { TrainerRail, TrainerTabBar } from "@/components/TrainerNav";
import { Skeleton, useRequiredTrainer } from "@/components/useDemo";

export default function TrainerLayout({ children }: { children: React.ReactNode }) {
  const { trainer } = useRequiredTrainer();
  return (
    <>
      <TrainerRail />
      <div className="flex min-h-full flex-1 flex-col md:pl-[4.5rem]">
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <Link prefetch={false} href="/t/" className="flex min-h-11 items-center gap-2 text-sm font-semibold tracking-tight text-ink">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-accent" />
            PayCoach
          </Link>
          <DemoBar trainerSwitch />
        </header>
        {trainer ? (
          <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 md:pb-10">
            {children}
          </main>
        ) : (
          <main className="mx-auto w-full max-w-3xl flex-1">
            <Skeleton />
          </main>
        )}
      </div>
      <TrainerTabBar />
    </>
  );
}
