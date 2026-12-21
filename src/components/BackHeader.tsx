import Link from "next/link";
import { IconArrowLeft } from "./icons";

/**
 * Encabezado de pantallas secundarias: botón circular con flecha (44 px) + etiqueta de a dónde
 * vuelve ("Clientes"). Props: href (ruta sin basePath) o onBack, label, right (nodo opcional a la derecha).
 */
export function BackHeader({
  href,
  onBack,
  label,
  right,
}: {
  href?: string;
  onBack?: () => void;
  label: string;
  right?: React.ReactNode;
}) {
  const circle =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink";
  return (
    <div className="flex h-14 items-center gap-2">
      {href ? (
        <Link prefetch={false} href={href} aria-label={`Volver a ${label}`} className={circle}>
          <IconArrowLeft className="h-[22px] w-[22px]" />
        </Link>
      ) : (
        <button type="button" onClick={onBack} aria-label={`Volver a ${label}`} className={circle}>
          <IconArrowLeft className="h-[22px] w-[22px]" />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-muted">{label}</span>
      {right}
    </div>
  );
}
