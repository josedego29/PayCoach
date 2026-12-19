"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Skeleton, useDemo } from "@/components/useDemo";
import { listTrainers, setActiveTrainer } from "@/lib/services";

export function CoachChooser() {
  const router = useRouter();
  const { mounted } = useDemo();
  if (!mounted) return <Skeleton />;
  const trainers = listTrainers();

  function enter(id: string) {
    setActiveTrainer(id);
    router.push("/t/");
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <Link prefetch={false} href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
        ← Volver
      </Link>
      <h1 className="mt-2 text-2xl font-bold">Elegí con quién probar</h1>
      <p className="mt-1 text-sm text-muted">Dos entrenadores de ejemplo, cada uno con sus clientes.</p>
      <div className="mt-5 space-y-4">
        {trainers.map((t) => (
          <div key={t.id} className="rounded-3xl border border-line bg-surface p-5">
            <p className="text-lg font-semibold">{t.name}</p>
            <p className="text-sm text-muted">
              {t.tier === "paid"
                ? "Plan pagado: clientes ilimitados, tarjeta y SINPE automático."
                : "Plan gratis: hasta 3 clientes, SINPE manual."}
            </p>
            <button
              type="button"
              onClick={() => enter(t.id)}
              className="mt-4 min-h-12 w-full rounded-xl bg-accent px-4 py-2 text-base font-semibold text-bg hover:bg-accent/90"
            >
              Entrar como {t.name.split(" ")[0]}
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
