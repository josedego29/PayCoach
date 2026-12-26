"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { IconArrowRight, IconDumbbell, IconUsers } from "@/components/icons";
import { BASE_PATH } from "@/lib/format";

type Which = "coach" | "cliente";

const LEAVE_MS = 300;
const RESET_MS = 1500;

/** Portada v10: fondo blanco, formas onduladas, logo grande centrado, slogan y las dos tarjetas de perfil. */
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
      setTimeout(() => router.push(href), LEAVE_MS),
      setTimeout(reset, RESET_MS),
    );
  }

  const card = (which: Which, href: string, title: string, text: string, icon: ReactNode) => (
    <Link
      prefetch={false}
      href={href}
      onClick={(e) => go(which, href, e)}
      className={`flex items-center gap-4 rounded-[28px] border border-line bg-bg p-5 shadow-float transition duration-300 ${
        open === which ? "scale-[1.04]" : open ? "scale-95 opacity-0" : "active:scale-[0.98]"
      }`}
    >
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-2xl font-bold leading-8">{title}</span>
        <span className="block text-sm leading-5 text-muted">{text}</span>
      </span>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
        <IconArrowRight className="h-5 w-5 [stroke-width:2.2]" />
      </span>
    </Link>
  );

  return (
    <main className="min-h-dvh bg-bg text-ink">
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-hidden">
        <Blobs />
        <div className={`flex flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] transition-opacity duration-300 ${open ? "opacity-90" : ""}`}>
          <div className="relative flex flex-1 flex-col items-center justify-end pb-6 pt-[min(150px,22dvh)] text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${BASE_PATH}/brand/flexivo-logo-dark.png`} alt="Flexivo" width={240} height={51} className="mb-6 block h-auto w-[240px]" />
            <h1 className="m-0 font-display text-balance text-[34px] font-bold leading-10 tracking-[-0.02em]">Entrená, gestioná y crecé</h1>
            <p className="mt-3 text-xs font-bold tracking-[0.28em] text-muted">
              MOVE<span className="text-accent-ink">.</span> MANAGE<span className="text-accent-ink">.</span> EVOLVE
              <span className="text-accent-ink">.</span>
            </p>
          </div>

          <nav aria-label="Elegí tu perfil" className="relative flex flex-col gap-3">
            {card("coach", "/t/", "Soy coach", "Gestioná tus clientes, tu agenda y tus rutinas en un solo lugar.", <IconUsers className="h-7 w-7" />)}
            {card("cliente", "/c/", "Soy cliente", "Tu vida fitness en un solo lugar: tu rutina, tus sesiones y tus pagos.", <IconDumbbell className="h-7 w-7" />)}
          </nav>
        </div>
      </div>
    </main>
  );
}

/** Formas decorativas: cuelgan de arriba a la derecha; en pantallas bajas se encogen para no tocar el logo. */
function Blobs() {
  return (
    <svg
      viewBox="0 0 400 320"
      preserveAspectRatio="xMaxYMin meet"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-x-0 top-0 h-auto max-h-[36dvh] w-full"
    >
      <defs>
        <linearGradient id="blob-teal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1CC9C6" />
          <stop offset="1" stopColor="#0B7F7D" />
        </linearGradient>
        <linearGradient id="blob-deep" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0B7F7D" />
          <stop offset="1" stopColor="#07151C" />
        </linearGradient>
      </defs>
      <g className="blob-a" style={{ transformOrigin: "300px 0px" }}>
        <path fill="url(#blob-teal)" opacity="0.22" d="M168 -20C150 40 92 62 46 108C-6 160 10 228 72 236C136 244 160 182 228 190C296 198 322 292 382 268C420 252 420 210 420 180V-20Z" />
      </g>
      <g className="blob-b" style={{ transformOrigin: "320px 0px" }}>
        <path fill="url(#blob-teal)" d="M204 -20C186 26 204 62 176 96C148 130 92 134 100 176C110 222 178 208 224 178C268 150 300 152 320 190C340 228 388 232 420 206V-20Z" />
        <path fill="url(#blob-deep)" d="M262 -20C250 24 278 40 290 70C304 106 334 132 372 126C398 122 410 108 420 100V-20Z" />
      </g>
      <circle className="blob-a [@media(max-height:720px)]:hidden" cx="54" cy="262" r="13" fill="url(#blob-teal)" style={{ transformOrigin: "54px 262px" }} />
    </svg>
  );
}
