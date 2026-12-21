import { useId } from "react";
import type { Mood } from "@/lib/domain/types";
import styles from "./MoodMascot.module.css";

const INK = "#07151C";
const line = { stroke: INK, strokeWidth: 2.6, fill: "none", strokeLinecap: "round" as const };

function OpenEyes({ look = 1 }: { look?: number }) {
  return (
    <>
      <circle cx="24" cy="36" r="5.2" fill="#FFFFFF" />
      <circle cx="40" cy="36" r="5.2" fill="#FFFFFF" />
      <circle cx="25" cy={36 + look} r="2.4" fill={INK} />
      <circle cx="41" cy={36 + look} r="2.4" fill={INK} />
    </>
  );
}

function Face({ kind }: { kind: Mood["kind"] }) {
  switch (kind) {
    case "feliz":
      return (
        <>
          <OpenEyes />
          <path d="M23 45 Q32 55 41 45" {...line} />
        </>
      );
    case "triste":
      return (
        <>
          <OpenEyes look={2} />
          {/* cejas caídas hacia afuera */}
          <path d="M19 31 L28 28.5" {...line} />
          <path d="M45 31 L36 28.5" {...line} />
          <path d="M25 51 Q32 44.5 39 51" {...line} />
        </>
      );
    case "celebrando":
      return (
        <>
          <path d="M19 37 Q24 30.5 29 37" {...line} />
          <path d="M35 37 Q40 30.5 45 37" {...line} />
          <path d="M23 43.5 Q32 46 41 43.5 Q39 55 32 55 Q25 55 23 43.5 Z" fill={INK} />
        </>
      );
    default:
      return (
        <>
          <OpenEyes />
          <path d="M26 47 Q32 50.5 38 47" {...line} />
        </>
      );
  }
}

const LABEL: Record<Mood["kind"], string> = {
  feliz: "Tu mascota está feliz",
  triste: "Tu mascota está triste",
  celebrando: "Tu mascota está celebrando",
  tranquilo: "Tu mascota está tranquila",
};

/** La mascota de la meta con la cara según el ánimo. */
export function MoodMascot({ kind, size = 76 }: { kind: Mood["kind"]; size?: number }) {
  const gid = useId();
  return (
    <svg key={kind} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={LABEL[kind]} className={`shrink-0 ${styles.mascot}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2AD6D0" />
          <stop offset="1" stopColor="#168CA8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="34" r="25" fill={`url(#${gid})`} />
      <path d="M9.5 27 Q32 15 54.5 27" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
      <Face kind={kind} />
      {kind === "celebrando" && (
        <g className={styles.confetti}>
          <rect x="4" y="8" width="6" height="6" rx="1" fill="#F6C766" transform="rotate(20 7 11)" />
          <circle cx="55" cy="9" r="3.5" fill="#FF9A92" />
          <path d="M28 1 L34 3 L29 8 Z" fill="#5EE38B" />
          <rect x="57" y="22" width="4" height="8" rx="1" fill="#B79CFF" transform="rotate(35 59 26)" />
        </g>
      )}
    </svg>
  );
}
