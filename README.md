# PayCoach — demo

Demo de cobro y recordatorios para entrenadores personales en Costa Rica. Sirve para **validar la
idea con entrenadores**, no es el producto: la pasarela de pago, WhatsApp y la base de datos están
simulados detrás de interfaces que se reemplazan después.

Especificación y decisiones: [`docs/DEMO_SPEC.md`](docs/DEMO_SPEC.md).
Cómo se trabaja con los tres agentes (Opus decide, Sonnet programa, Haiku verifica): [`CLAUDE.md`](CLAUDE.md).

## Correrlo

```bash
npm install
npm run build && npm start      # http://localhost:3000
```

Elegí un entrenador en la portada: **Andrés** (plan pagado: tarjeta y SINPE automático) o
**Sofía** (plan gratis: SINPE manual, hasta 3 clientes). La barra de arriba tiene "Avanzar 1 día"
y "Correr cron diario" para mostrar vencimientos y recordatorios sin esperar.

## Guion de 5 minutos para una entrevista

1. Panel de Andrés: cuánto cobró este mes y quién le debe.
2. Confirmar el SINPE pendiente de Gabriel (un toque).
3. "Enviar recordatorio" a Fernanda y mostrar el mensaje en "WhatsApp simulado".
4. Abrir el enlace del cliente de Fernanda, pagar con tarjeta en la pasarela simulada y volver al
   panel: pasó a "Al día" sin que Andrés hiciera nada.
5. "Avanzar 1 día" + "Correr cron diario": los recordatorios salen solos.
6. Preguntar: *¿cuánto pagarías por esto al mes? ¿Me pagás el primer mes por adelantado?*

## Chequeos

```bash
npm run typecheck && npm run lint && npm test     # 42 pruebas unitarias
PORT=3100 npm start &  BASE_URL=http://localhost:3100 npm run e2e   # 16 casos de punta a punta
```

## Simulado vs. real

| Pieza | En el demo | Para producción |
|---|---|---|
| Datos | Memoria del proceso (se pierden al reiniciar) | Supabase con Row Level Security |
| Pasarela | `MockGatewayProvider`, tarifas inventadas | Adaptador ONVO o Tilopay según sus respuestas |
| WhatsApp | Bandeja simulada | WhatsApp Cloud API con plantillas de utilidad |
| Acceso | Cookie para elegir entrenador | Enlace mágico de Supabase |
| Cron | Botón / `GET /api/cron/daily` | Cron de Vercel |
