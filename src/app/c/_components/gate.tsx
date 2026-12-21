"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/Card";
import { Skeleton, useStore } from "@/components/useDemo";
import { buttonClass } from "@/components/Button";
import { getActiveClientToken } from "@/lib/services";

/** Espera a que haya datos locales y entrega el token del cliente activo. */
export function ClientGate({ children }: { children: (token: string) => ReactNode }) {
  const { mounted } = useStore();
  if (!mounted) return <Skeleton />;
  return <>{children(getActiveClientToken())}</>;
}

/** Enlace que no existe o ya no sirve. */
export function InvalidLink() {
  return (
    <div className="pt-10">
      <Card className="space-y-3 text-center">
        <h1 className="font-display text-2xl font-semibold">Este enlace no es válido</h1>
        <p className="text-sm text-muted">Pedile a tu coach que te mande el enlace de nuevo.</p>
        <Link prefetch={false} href="/" className={buttonClass({ full: true, className: "mt-2" })}>
          Volver a la portada
        </Link>
      </Card>
    </div>
  );
}

/** Aviso discreto de datos de ejemplo. */
export function ExampleNote() {
  return <p className="mt-6 text-center text-xs text-muted">Datos de ejemplo</p>;
}
