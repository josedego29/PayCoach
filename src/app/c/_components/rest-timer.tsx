"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";

interface TimerState {
  /** Qué ejercicio tiene la cuenta (una sola a la vez). */
  id: string;
  totalMs: number;
  /** Instante en que termina; null si está en pausa. Con Date.now() no se desfasa al bloquear el teléfono. */
  endAt: number | null;
  leftMs: number;
}

let audio: AudioContext | null = null;

/** Se llama dentro de un toque: iOS solo habilita el sonido así. */
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
    const src = audio.createBufferSource();
    src.buffer = audio.createBuffer(1, 1, 22050);
    src.connect(audio.destination);
    src.start();
  } catch {
    /* sin Web Audio: queda el aviso en pantalla */
  }
}

function alertDone() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (!audio) return;
    void audio.resume();
    const t = audio.currentTime;
    [0, 0.22].forEach((delay) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.35, t + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.18);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.2);
    });
  } catch {
    /* el texto en pantalla ya avisa */
  }
}

export function useRestTimer() {
  const [timer, setTimer] = useState<TimerState | null>(null);
  const alerted = useRef(false);
  const endAt = timer?.endAt ?? null;

  useEffect(() => {
    if (endAt === null) return;
    const tick = () => {
      const leftMs = Math.max(0, endAt - Date.now());
      setTimer((t) => (t && t.endAt === endAt ? { ...t, leftMs, endAt: leftMs === 0 ? null : endAt } : t));
      if (leftMs === 0 && !alerted.current) {
        alerted.current = true;
        alertDone();
      }
    };
    const interval = setInterval(tick, 200);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [endAt]);

  function start(id: string, seconds: number) {
    unlockAudio();
    alerted.current = false;
    const totalMs = seconds * 1000;
    setTimer({ id, totalMs, leftMs: totalMs, endAt: Date.now() + totalMs });
  }
  function pause() {
    setTimer((t) => (t?.endAt ? { ...t, leftMs: Math.max(0, t.endAt - Date.now()), endAt: null } : t));
  }
  function resume() {
    unlockAudio();
    setTimer((t) => (t && t.endAt === null && t.leftMs > 0 ? { ...t, endAt: Date.now() + t.leftMs } : t));
  }
  return { timer, start, pause, resume, close: () => setTimer(null) };
}

export type RestTimer = ReturnType<typeof useRestTimer>;

const R = 52;
const C = 2 * Math.PI * R;

export function RestPanel({ rest, name }: { rest: RestTimer; name: string }) {
  const { timer } = rest;
  if (!timer) return null;
  const done = timer.leftMs === 0;
  const paused = !done && timer.endAt === null;
  const seconds = Math.ceil(timer.leftMs / 1000);
  return (
    <div role="group" aria-label={`Descanso de ${name}`} className="anim-fade mt-3 flex flex-col items-center gap-3 rounded-2xl bg-surface2 p-4">
      <div className="relative h-40 w-40">
        <svg viewBox="0 0 120 120" aria-hidden="true" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={R} fill="none" stroke="var(--track)" strokeWidth="9" />
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${(timer.leftMs / timer.totalMs) * C} ${C}`}
            opacity={done ? 0 : 1}
          />
        </svg>
        <div role="timer" aria-label={`Quedan ${seconds} segundos`} className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-5xl font-semibold tabular-nums">{seconds}</span>
          <span className="text-[13px] text-muted">{paused ? "en pausa" : "segundos"}</span>
        </div>
      </div>
      <p role="status" className="min-h-5 text-[15px] font-semibold text-accent-ink">
        {done ? "¡Listo! A la siguiente serie." : ""}
      </p>
      <div className="flex w-full gap-2">
        {!done && (
          <Button size="sm" className="flex-1" onClick={paused ? rest.resume : rest.pause}>
            {paused ? "Seguir" : "Pausa"}
          </Button>
        )}
        <Button size="sm" variant="outline" className="flex-1" onClick={() => rest.start(timer.id, timer.totalMs / 1000)}>
          Reiniciar
        </Button>
        <Button size="sm" variant="outline" className="flex-1" onClick={rest.close}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
