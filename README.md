# Flexivo — demo

Demo de app para entrenadores personales independientes en Costa Rica: el coach vende **paquetes de
sesiones con un solo cobro**, valida la asistencia y motiva a sus clientes; el cliente agenda solo,
paga y sigue su progreso. Sirve para **recoger feedback de entrenadores**, no es el producto. Corre
completo en el navegador: se instala en el teléfono ("Agregar a inicio"), funciona sin conexión y
guarda los datos de ejemplo solo en ese dispositivo. Pagos, notificaciones y WhatsApp están simulados.

(El repositorio se sigue llamando PayCoach para no cambiar la URL ya compartida.)

Especificación y decisiones: [`docs/DEMO_SPEC.md`](docs/DEMO_SPEC.md) (sección v6 para Flexivo).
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
- **Android (Chrome)**: Ajustes del coach → "Instalar la app", o menú ⋮ → Instalar app.

Cada teléfono tiene su propio demo: los datos viven ahí. Píldora **Demo** → "Restablecer datos de
ejemplo" vuelve al inicio.

## Guion para mostrarlo a un coach

Antes de empezar: **Demo** → "Restablecer datos de ejemplo". Si la sesión de las 6:00 ya pasó o
todavía no empieza, **Demo → Hora** permite congelar la hora para mostrar la asistencia.

1. **Soy coach**: lo cobrado del mes arriba, la agenda de hoy. Marcar "Asistió" en Valeria.
2. "Mensajes para tus clientes": enviar una felicitación ya armada (un toque).
3. Confirmar un SINPE por confirmar. Ver Pendientes y la campana de Notificaciones (deuda con el
   WhatsApp de ejemplo).
4. Clientes → filtro "Vencido" → Esteban. Detalle de Valeria → "Asignar" una rutina favorita.
5. **Soy cliente** (Valeria): meta, racha de sesiones, mensaje del coach, próximas sesiones.
6. "+" → "Agendar sesión" en un espacio libre. "+" → "Pagar o renovar": paquete con un solo cobro.
7. Rutinas → "Cómo hacerlo" y "Ver video".
8. Preguntas que importan: *¿Vendés por paquete o por mes? ¿Qué paquetes y precios reales usás?
   ¿Una falta descuenta la sesión? ¿Cuánto pagarías por Flexivo PRO?*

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
| Cobro del paquete | Tarjeta guardada simulada (webhook firmado en el navegador) o SINPE con "Confirmar" del coach | Pasarela real y conciliación de SINPE desde un servidor |
| Mensajes del coach | "Enviar" los deja en el Inicio del cliente; no sale nada | Mensajes guardados y entregados |
| WhatsApp por cobro vencido | Solo un ejemplo en Notificaciones | WhatsApp Business API con plantillas aprobadas |
| Pregunta de asistencia | Botones en la agenda y en Notificaciones | Notificación push programada |
| Acceso | "Soy coach" / "Soy cliente" en la portada | Cuentas reales |

Los nombres y teléfonos (8888-xxxx) de los datos de ejemplo son inventados.

## Datos de ejercicios

107 ejercicios basados en [free-exercise-db](https://github.com/yuhonas/free-exercise-db), cuyos
datos están en dominio público (Unlicense); traducidos al español en `src/lib/exercises/`. **No se
usan las imágenes del dataset**: su autor advierte que no son de dominio público. Para fotos o
videos en el producto real hay que licenciarlos o producirlos.
