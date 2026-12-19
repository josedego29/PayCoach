import type { ExerciseCategory, MuscleGroup } from "@/lib/domain/types";

// Íconos propios por familia muscular (trazo 24×24, decorativos). Sin imágenes del dataset.

type Family = "superior" | "piernas" | "core" | "estiramiento" | "cardio";

const FAMILY: Record<MuscleGroup, Family> = {
  Pecho: "superior",
  Espalda: "superior",
  Hombros: "superior",
  "Bíceps": "superior",
  "Tríceps": "superior",
  Antebrazos: "superior",
  Trapecio: "superior",
  Cuello: "superior",
  Abdomen: "core",
  "Zona lumbar": "core",
  "Glúteos": "piernas",
  "Cuádriceps": "piernas",
  Isquiotibiales: "piernas",
  Pantorrillas: "piernas",
  Aductores: "piernas",
  Abductores: "piernas",
};

function familyOf(muscle: MuscleGroup, category?: ExerciseCategory): Family {
  if (category === "estiramiento") return "estiramiento";
  if (category === "cardio" || category === "pliometria") return "cardio";
  return FAMILY[muscle];
}

function Glyph({ family }: { family: Family }) {
  switch (family) {
    case "superior": // torso con hombros
      return (
        <>
          <circle cx="12" cy="5.5" r="2.5" />
          <path d="M4 20v-5.5C4 11.5 6 9.5 8.5 9h7c2.5.5 4.5 2.5 4.5 5.5V20" />
          <path d="M12 9.5v5" />
        </>
      );
    case "piernas": // dos piernas
      return (
        <>
          <path d="M8 3h8l-1 8 1 10" />
          <path d="M8 3l1 8-1 10" />
          <path d="M6 21h4M14 21h4" />
        </>
      );
    case "core": // abdomen en bloques
      return (
        <>
          <rect x="6" y="3.5" width="12" height="17" rx="5" />
          <path d="M12 3.5v17M6.5 9h11M6.5 14.5h11" />
        </>
      );
    case "estiramiento": // figura con brazos arriba
      return (
        <>
          <circle cx="12" cy="4.5" r="2" />
          <path d="M5 3l5 6.5M19 3l-5 6.5" />
          <path d="M12 8v6l-3.5 7M12 14l3.5 7" />
        </>
      );
    case "cardio": // pulso
      return <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />;
  }
}

export function MuscleIcon({
  muscle,
  category,
  className = "h-6 w-6",
}: {
  muscle: MuscleGroup;
  category?: ExerciseCategory;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <Glyph family={familyOf(muscle, category)} />
    </svg>
  );
}
