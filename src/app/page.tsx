"use client";

import { useRouter } from "next/navigation";
import { InstallPrompt } from "@/components/InstallPrompt";
import { useDemo } from "@/components/useDemo";
import { BASE_PATH } from "@/lib/format";
import { listTrainers, setActiveTrainer } from "@/lib/services";

export default function Home() {
  const router = useRouter();
  const { mounted } = useDemo();
  const trainers = mounted ? listTrainers() : [];

  function enter(id: string) {
    setActiveTrainer(id);
    router.push("/t/");
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-[max(2rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${BASE_PATH}/icons/icon-192.png`} alt="" width={48} height={48} className="rounded-xl" />
        <h1 className="text-3xl font-bold tracking-tight">PayCoach</h1>
      </div>
      <p className="mt-4 text-xl font-medium text-slate-800">
        Cobrá a tus clientes sin perseguirlos: tarjeta, SINPE Móvil y recordatorios por WhatsApp.
      </p>
      <p role="note" className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
        Demo — datos simulados, se guardan solo en este teléfono.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Elegí con quién probar</h2>
      <div className="mt-3 space-y-3">
        {!mounted && (
          <>
            <div className="h-32 animate-pulse rounded-xl bg-slate-200" />
            <div className="h-32 animate-pulse rounded-xl bg-slate-200" />
          </>
        )}
        {trainers.map((t) => (
          <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-lg font-semibold">{t.name}</p>
            <p className="text-sm text-slate-600">
              {t.tier === "paid"
                ? "Plan pagado: clientes ilimitados, tarjeta y SINPE automático."
                : "Plan gratis: hasta 3 clientes, SINPE manual."}
            </p>
            <button
              type="button"
              onClick={() => enter(t.id)}
              className="mt-3 min-h-12 w-full rounded-lg bg-teal-700 px-4 py-2 text-base font-semibold text-white hover:bg-teal-800"
            >
              Entrar como {t.name.split(" ")[0]}
            </button>
          </div>
        ))}
      </div>

      <InstallPrompt className="mt-6" />

      <h2 className="mt-8 text-lg font-semibold">Qué podés probar</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
        <li>Ver quién debe plata y mandarle un recordatorio con un toque.</li>
        <li>Abrir el enlace de un cliente y pagar con la pasarela simulada.</li>
        <li>Avanzar el reloj del demo para ver vencimientos y correr el cron diario.</li>
        <li>Revisar la bandeja de WhatsApp simulada y su costo estimado.</li>
      </ul>
    </main>
  );
}
