import { DemoBar } from "@/components/DemoBar";
import { listTrainers } from "@/lib/services";
import { selectTrainer } from "./actions";

export const dynamic = "force-dynamic";

export default function Home() {
  const trainers = listTrainers();
  return (
    <>
      <DemoBar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <h1 className="text-3xl font-bold tracking-tight">PayCoach</h1>
        <p className="mt-2 text-lg text-slate-700">
          Cobrá a tus clientes sin perseguirlos: tarjeta, SINPE Móvil y recordatorios por WhatsApp.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Esto es un demo para validar la idea con entrenadores. Los pagos, los mensajes de WhatsApp y los datos son
          simulados: no se cobra nada ni se manda nada de verdad.
        </p>

        <h2 className="mt-8 text-xl font-semibold">Elegí con quién probar</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {trainers.map((t) => (
            <form key={t.id} action={selectTrainer} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <input type="hidden" name="trainerId" value={t.id} />
              <p className="text-lg font-semibold">{t.name}</p>
              <p className="text-sm text-slate-600">
                {t.tier === "paid"
                  ? "Plan pagado: clientes ilimitados, tarjeta y SINPE automático."
                  : "Plan gratis: hasta 3 clientes, SINPE manual."}
              </p>
              <button className="mt-3 min-h-11 w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
                Entrar como {t.name.split(" ")[0]}
              </button>
            </form>
          ))}
        </div>

        <h2 className="mt-8 text-xl font-semibold">Qué podés probar</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
          <li>Ver quién debe plata y mandarle un recordatorio con un toque.</li>
          <li>Abrir el enlace de un cliente y pagar con la pasarela simulada.</li>
          <li>Avanzar el reloj del demo para ver vencimientos y correr el cron diario.</li>
          <li>Revisar la bandeja de WhatsApp simulada y su costo estimado.</li>
        </ul>
      </main>
    </>
  );
}
