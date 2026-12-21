import { useId } from "react";

/** Mascota de la meta (Inicio del cliente). Props: `size` en px (64 por defecto). */
export function Mascot({ size = 64, className }: { size?: number; className?: string }) {
  const gid = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2AD6D0" />
          <stop offset="1" stopColor="#168CA8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="34" r="25" fill={`url(#${gid})`} />
      <path d="M9.5 27 Q32 15 54.5 27" stroke="#07151C" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="24" cy="36" r="5.2" fill="#FFFFFF" />
      <circle cx="40" cy="36" r="5.2" fill="#FFFFFF" />
      <circle cx="25" cy="37" r="2.4" fill="#07151C" />
      <circle cx="41" cy="37" r="2.4" fill="#07151C" />
      <path d="M24.5 46 Q32 52.5 39.5 46" stroke="#07151C" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}
