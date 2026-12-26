/** Enlace a WhatsApp del coach con el mensaje armado (no envía nada solo). */
export function CoachWhatsappButton({ url, coach }: { url: string; coach: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      className="flex min-h-11 items-center justify-center rounded-full border-[1.5px] border-accent bg-accent/12 px-4 py-2 text-center text-sm font-semibold !text-accent-ink"
    >
      Escribirle a {coach}
    </a>
  );
}
