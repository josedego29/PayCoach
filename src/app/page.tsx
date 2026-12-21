"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { IconArrowRight } from "@/components/icons";
import { BASE_PATH } from "@/lib/format";

type Which = "coach" | "cliente";

const EASE = "cubic-bezier(0.7, 0, 0.2, 1)";
const GROW_MS = 650;
const RESET_MS = 1700;

/** Portada: dos bloques que al tocarlos crecen a pantalla completa y navegan a /t/ o /c/. */
export default function Home() {
  const router = useRouter();
  const [open, setOpen] = useState<Which | null>(null);
  const busy = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const reset = useCallback(() => {
    clearTimers();
    busy.current = false;
    setOpen(null);
  }, [clearTimers]);

  // Al volver (atrás, bfcache incluido) la portada arranca en su estado inicial.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) reset();
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      clearTimers();
    };
  }, [reset, clearTimers]);

  function go(which: Which, href: string, e: MouseEvent<HTMLAnchorElement>) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // el enlace navega solo
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setOpen(which);
    timers.current.push(
      setTimeout(() => router.push(href), GROW_MS),
      setTimeout(reset, RESET_MS),
    );
  }

  const coachStyle = {
    flex: open === "coach" ? "1000 1 0" : open === "cliente" ? "0.01 1 0" : "480 1 0",
    borderRadius: open === "coach" ? "0" : "0 0 36px 36px",
    transition: `flex ${GROW_MS}ms ${EASE}, border-radius ${GROW_MS}ms ${EASE}`,
  };
  const clienteStyle = {
    flex: open === "cliente" ? "1000 1 0" : open === "coach" ? "0.01 1 0" : "364 1 0",
    transition: `flex ${GROW_MS}ms ${EASE}`,
  };
  const fade = (hide: boolean) => ({ opacity: hide ? 0 : 1, transition: "opacity 0.35s ease" });

  const arrow = (
    <span className="flex h-[60px] w-[60px] flex-none items-center justify-center rounded-full bg-[#1CC9C6] text-[#032A2E]">
      <IconArrowRight className="h-7 w-7 [stroke-width:2.2]" />
    </span>
  );

  return (
    <main className="min-h-dvh bg-[#0B3A46]">
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-[#0B3A46]">
        <Link
          prefetch={false}
          href="/t/"
          onClick={(e) => go("coach", "/t/", e)}
          className="flex min-h-0 flex-col overflow-hidden bg-[#07151C] text-[#EAF6F7]"
          style={coachStyle}
        >
          <div
            className="box-border flex min-h-0 flex-1 flex-col justify-between px-7 pb-8 pt-[max(2rem,env(safe-area-inset-top))]"
            style={fade(open === "cliente")}
          >
            <div>
              <h1 className="m-0 leading-[0]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${BASE_PATH}/brand/flexivo-logo.png`} alt="Flexivo" width={196} className="block h-auto w-[196px]" />
              </h1>
              <p className="mt-3.5 text-xs font-bold tracking-[0.28em] text-[#8FB0B8]">
                MOVE<span className="text-[#1CC9C6]">.</span> MANAGE<span className="text-[#1CC9C6]">.</span> EVOLVE
                <span className="text-[#1CC9C6]">.</span>
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[46px] font-bold leading-[60px] tracking-[-0.02em] text-[#EAF6F7]">Soy coach</h2>
                {arrow}
              </div>
              <p className="mt-2.5 text-[15px] leading-[22px] text-[#8FB0B8]">
                Cobrá tus paquetes en automático, validá asistencias y mantené motivados a tus clientes.
              </p>
            </div>
          </div>
        </Link>
        <Link
          prefetch={false}
          href="/c/"
          onClick={(e) => go("cliente", "/c/", e)}
          className="flex min-h-0 flex-col overflow-hidden text-[#F2FBFB]"
          style={clienteStyle}
        >
          <div
            className="box-border flex min-h-0 flex-1 flex-col justify-end px-7 pb-[max(2.25rem,env(safe-area-inset-bottom))]"
            style={fade(open === "coach")}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[46px] font-bold leading-[60px] tracking-[-0.02em] text-[#F2FBFB]">Soy cliente</h2>
              {arrow}
            </div>
            <p className="mt-2.5 text-[15px] leading-[22px] text-[#A9CBD1]">
              Agendá tus sesiones, seguí tu progreso hacia tu meta y pagá tu paquete desde un solo lugar.
            </p>
          </div>
        </Link>
      </div>
    </main>
  );
}
