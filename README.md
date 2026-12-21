# PayCoach — demo

Demo de cobro y recordatorios para entrenadores personales en Costa Rica. Sirve para **validar la
idea con entrenadores**, no es el producto. Corre completo en el navegador: se instala en el
teléfono ("Agregar a inicio"), funciona sin conexión y guarda los datos de ejemplo solo en ese
dispositivo. La pasarela de pago y WhatsApp están simulados.

Especificación y decisiones: [`docs/DEMO_SPEC.md`](docs/DEMO_SPEC.md).
Cómo se trabaja con los tres agentes (Opus decide, Sonnet programa, Haiku verifica): [`CLAUDE.md`](CLAUDE.md).

## Correrlo

```bash
npm install
npm run dev                      # http://localhost:3000 (desarrollo)
npm run build                    # sitio estático en out/
```

Para publicarlo en GitHub Pages: Actions → "Publicar demo" → Run workflow (compila con
`BASE_PATH=/PayCoach`). Settings → Pages → Source debe estar en "GitHub Actions".

## Instalarlo en el teléfono

- **iPhone (Safari)**: Compartir → Agregar a inicio.
- **Android (Chrome)**: botón "Instalar app" en la portada, o menú ⋮ → Instalar app.

Cada teléfono tiene su propio demo. El enlace del cliente solo abre en el mismo teléfono, porque
los datos viven ahí. "Reiniciar demo" vuelve a los datos de ejemplo.

## Guion de 5 minutos para una entrevista

Antes de empezar: botón **Demo** → "Reiniciar demo".

1. **Soy coach → Entrar como Andrés**: el total cobrado del mes arriba, la agenda de hoy y quién debe.
2. Confirmar el SINPE pendiente de Gabriel (un toque).
3. "Enviar recordatorio" a Fernanda y mostrar el mensaje en Demo → "WhatsApp simulado".
4. Abrir a Fernanda → "Ver como cliente" → pagar con tarjeta en la pasarela simulada. Volver al
   panel: pasó a "Al día" sin que Andrés hiciera nada.
5. Demo → "Avanzar 1 día" + "Correr cron diario": los recordatorios salen solos.
6. Abrir a Ana → "Asignar rutina" → elegir ejercicios de la biblioteca → guardar.
7. **Soy cliente**: lo que ve el cliente (próximo pago, rutinas, medidas). Agenda, rutinas y
   medidas son datos de ejemplo; el producto que se valida es el cobro.
8. Preguntar: *¿cuánto pagarías por esto al mes? ¿Me pagás el primer mes por adelantado?*

## Chequeos

```bash
npm run typecheck && npm run lint && npm test
BASE_PATH=/PayCoach npm run build    # luego servir out/ bajo /PayCoach y:
BASE_URL=http://localhost:3400/PayCoach npm run e2e
```

## Simulado vs. real

| Pieza | En el demo | Para producción |
|---|---|---|
| Datos | `localStorage` del teléfono | Supabase con Row Level Security |
| Pasarela | Simulada; el webhook se firma y verifica en el navegador; tarifas inventadas | Adaptador ONVO o Tilopay; webhook verificado en el servidor |
| WhatsApp | Bandeja simulada | WhatsApp Cloud API con plantillas de utilidad |
| Acceso | Elegir entrenador en la portada | Enlace mágico de Supabase |
| Cron | Botón "Correr cron diario" | Cron de Vercel o Supabase |

Los nombres y teléfonos (8888-xxxx) de los datos de ejemplo son inventados.

## Datos de ejercicios

107 ejercicios basados en [free-exercise-db](https://github.com/yuhonas/free-exercise-db), cuyos
datos están en dominio público (Unlicense); traducidos al español en `src/lib/exercises/`. **No se
usan las imágenes del dataset**: su autor advierte que no son de dominio público. Para fotos o
videos en el producto real hay que licenciarlos o producirlos.
