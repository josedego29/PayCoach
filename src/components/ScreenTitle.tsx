import { DemoPill } from "./DemoPill";

/**
 * Título de pantalla principal (30 px, Space Grotesk) con la píldora Demo a la derecha.
 * Props: title, eyebrow (línea chica arriba, p. ej. "Tu coach: Andrés"; con eyebrow el título
 * baja a 26 px), subtitle (línea muted debajo), demo (default true: muestra DemoPill),
 * right (reemplaza a la píldora, p. ej. campana + píldora).
 */
export function ScreenTitle({
  title,
  eyebrow,
  subtitle,
  demo = true,
  right,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  demo?: boolean;
  right?: React.ReactNode;
}) {
  return (
    <header>
      <div className="flex min-h-14 items-center justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && <p className="text-sm leading-[18px] text-muted">{eyebrow}</p>}
          <h1
            className={`truncate font-display font-semibold text-ink ${
              eyebrow ? "text-[26px] leading-8" : "text-[30px] leading-9"
            }`}
          >
            {title}
          </h1>
        </div>
        {right ?? (demo ? <DemoPill /> : null)}
      </div>
      {subtitle && <p className="mt-1 text-sm leading-5 text-muted">{subtitle}</p>}
    </header>
  );
}
