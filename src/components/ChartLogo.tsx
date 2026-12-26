/**
 * Logo del coach en la esquina de un gráfico (24 px, opacidad suave). Props: src (data URL del
 * logo, o null = no se muestra nada), alt ("Logo de {negocio}"). Ponelo dentro de la cabecera
 * del gráfico (no encima de los datos).
 */
export function ChartLogo({ src, alt }: { src: string | null; alt: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={24} height={24} className="pointer-events-none h-6 w-6 shrink-0 rounded-md object-contain opacity-70" />;
}
