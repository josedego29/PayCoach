# PayCoach — especificación del demo

Fuente: el plan "App de cobro para entrenadores personales en Costa Rica".
Este demo es una herramienta para **validar con entrenadores**, no el producto. Todo lo externo
(pasarela, WhatsApp, base de datos) está simulado detrás de interfaces que se reemplazan después.

## Qué demuestra (las 5 funciones del MVP)

1. **Clientes y planes**: mensualidad o paquete de sesiones, con contador de sesiones restantes.
2. **Cobro automático con tarjeta**: vía pasarela simulada, confirmado por webhook firmado.
3. **SINPE Móvil**: manual (cliente reporta referencia, entrenador toca "Confirmar") en plan gratis;
   automático vía pasarela en plan pagado.
4. **Pendientes y recordatorios por WhatsApp**: lista de morosos + cron diario que manda mensajes
   (a una bandeja simulada, con costo estimado).
5. **Enlace del cliente** `/c/[token]`: su plan, su estado, botón de pagar. Sin cuenta.

Más: total cobrado del mes y CSV mensual para facturación (no es factura electrónica).

Fuera de alcance: agenda, rutinas, panel de ingresos, facturación electrónica, login real.

## Decisiones (no reabrir sin hablar con el agente de decisiones)

- **Stack**: Next.js 16 (App Router) + TypeScript + Tailwind 4. Node 22. Vitest para unitarias.
- **Datos**: repositorio en memoria en `globalThis` con datos semilla. Todas las consultas filtran
  por `trainerId` (simula RLS de Supabase). Se reemplaza por Supabase después; por eso la UI solo
  habla con `src/lib/services.ts`.
- **Pasarela**: `MockGatewayProvider` implementa `PaymentProvider` (modelo marketplace tipo ONVO:
  cobro en nombre de la cuenta conectada del entrenador, comisión de plataforma automática).
  Tarifas simuladas (3,5% pasarela, 1% plataforma), **etiquetadas como simuladas en la UI**.
- **Webhooks**: firma HMAC-SHA256 del cuerpo crudo en header `x-mock-signature` (hex), secreto
  `MOCK_WEBHOOK_SECRET` con valor por defecto `demo-secret` en desarrollo. Comparación en tiempo
  constante. Idempotencia por `event.id`: un evento repetido responde 200 y no hace nada.
  Firma inválida → 401. Responder rápido.
- **Nunca** guardar datos de tarjeta. Solo IDs de pasarela.
- **Moneda**: colones enteros, formato `₡25 000` con `Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 })`.
- **Fechas**: zona `America/Costa_Rica`. El reloj del demo tiene un desfase de días controlable
  ("Avanzar un día") para mostrar vencimientos sin esperar.
- **Idioma de la UI**: español de Costa Rica con voseo ("Confirmá", "Pagá").

## Reglas de negocio

- **Estado mensual**: `vencido` si `paidThrough` es null o `< hoy`; `por_vencer` si vence en 0–3
  días; si no, `al_dia`.
- **Estado por sesiones**: `vencido` con 0 sesiones; `por_vencer` con 1; si no, `al_dia`.
- **Pago confirmado mensual**: `paidThrough = sumarUnMes(max(paidThrough, hoy - 1 día))`.
  Si estaba al día, extiende desde su fecha; si estaba vencido, cubre desde hoy.
  Sumar un mes respeta fin de mes (31 ene + 1 mes = 28/29 feb).
- **Pago confirmado por sesiones**: `sessionsRemaining += plan.sessionCount`.
- **Monto adeudado**: el precio del plan.
- **Plan gratis**: máximo 3 clientes; solo `sinpe_manual`. **Plan pagado**: sin límite; `card`,
  `sinpe_gateway` y `sinpe_manual`.
- **Recordatorios automáticos** (cron diario), máximo uno por cliente por día y máximo 3
  automáticos por cliente por periodo de cobro (control de costo de WhatsApp):
  - `upcoming`: 3 días antes de vencer (mensual) o cuando queda 1 sesión.
  - `due_today`: el día que vence.
  - `overdue`: a los 1, 3 y 7 días de atraso.
  - "Periodo de cobro" se reinicia cuando se confirma un pago.
- **Mensajes**: plantilla de utilidad, corta, con nombre del cliente, monto, fecha y el enlace
  `/c/[token]`. Ejemplo: "Hola Ana, tu mensualidad con Andrés (₡35 000) vence el 21/12. Pagá
  aquí: {enlace}". Costo estimado mostrado: US$0,0113 por mensaje.
- **SINPE manual**: el cliente envía la referencia (6 a 30 caracteres alfanuméricos); se crea un
  pago `pending_confirmation`. Una referencia ya usada por el mismo entrenador se rechaza.
- **Sin pago doble**: mientras el cliente tenga un pago `pending_confirmation`, su enlace no ofrece
  ningún método de pago (`availableMethods` vacío) y muestra "Ya reportaste un SINPE de ₡X el
  DD/MM. Tu entrenador lo está revisando." El servidor también lo impone: `startGatewayCheckout`
  y `submitManualSinpe` lanzan Error. Si el entrenador lo rechaza ("No me llegó"), los métodos
  vuelven a aparecer.

## Datos semilla

- Entrenador **Andrés Mora** (plan pagado, cuenta conectada `acct_mock_andres`, SINPE 8888-1111):
  planes "Mensualidad 3x semana" ₡35 000 y "Paquete 10 sesiones" ₡60 000. ~7 clientes con estados
  mezclados: 2 vencidos, 2 por vencer, 2 al día, 1 de sesiones con 1 restante, y un SINPE manual
  esperando confirmación.
- Entrenadora **Sofía Jiménez** (plan gratis, SINPE 8888-2222): plan "Mensualidad" ₡25 000,
  3 clientes (llegó al límite).

## Rutas

| Ruta | Qué es |
|---|---|
| `/` | Portada del demo: qué es, elegir entrenador (cookie `demo_trainer`), controles del reloj |
| `/t` | Panel: total del mes, SINPE por confirmar, pendientes con "Enviar recordatorio", clientes |
| `/t/clientes/nuevo` | Alta de cliente |
| `/t/clientes/[id]` | Detalle: estado, enlace del cliente (copiar), pagos, descontar sesión |
| `/t/planes` | Planes del entrenador y alta de plan |
| `/t/reporte` | Total del mes y descarga del CSV |
| `/c/[token]` | Enlace del cliente (PWA, móvil primero) |
| `/mock-gateway/checkout/[sessionId]` | Checkout simulado de la pasarela (aviso visible de "simulado") |
| `/demo/whatsapp` | Bandeja simulada de WhatsApp con costo estimado |
| `POST /api/webhooks/payments` | Webhook de la pasarela |
| `GET\|POST /api/cron/daily` | Cron diario; exige header `authorization: Bearer ${CRON_SECRET}` (por defecto `demo-cron`) |
| `GET /api/reports/[month]` | CSV del mes (entrenador por cookie) |

## Propiedad de archivos (para trabajo en paralelo)

- **Backend (Sonnet)**: `src/lib/**` (implementa `services.ts`, no cambia sus firmas),
  `src/app/api/**`, pruebas `src/lib/**/*.test.ts`.
- **UI (Sonnet)**: `src/app/**` excepto `src/app/api/**`, `src/components/**`, `public/**`.
  Importa solo de `@/lib/services`, `@/lib/domain/types` y `@/lib/format`.
- **Verificación (Haiku)**: no edita código de la app; escribe pruebas e2e en `e2e/**` y reporta.
- Los contratos (`src/lib/domain/types.ts`, `src/lib/payments/types.ts`, firmas de
  `src/lib/services.ts`) los cambia solo el agente de decisiones.
