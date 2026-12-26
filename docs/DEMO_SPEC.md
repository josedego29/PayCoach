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

## Versión estática instalable (v2) — reemplaza a la versión con servidor

Objetivo: que cualquier entrenador abra el demo en su teléfono, lo agregue a la pantalla de
inicio y lo use como una app, sin servidor y sin conexión.

- **Todo corre en el navegador.** `next.config.ts` usa `output: "export"` y `BASE_PATH` opcional.
  No hay route handlers, server actions, `cookies()` ni `headers()`. Las páginas son client
  components que leen de `@/lib/services`.
- **Estado en el dispositivo**: `localStorage`, clave `paycoach-demo-v1`. Se serializa todo
  (incluidos `processedEvents` y `checkoutSessions`, que hoy son Set/Map). Si el JSON guardado no
  se puede leer, se vuelve a la semilla. Cada teléfono tiene su propio demo.
- **Reactividad**: la UI usa `useSyncExternalStore(subscribe, getStoreVersion, () => 0)` y no
  muestra datos hasta montar en el cliente (en el prerender no hay localStorage).
- **Entrenador activo**: `getActiveTrainerId()` / `setActiveTrainer()` en localStorage.
- **Webhook**: la pasarela simulada firma el evento con HMAC-SHA256 (Web Crypto) y lo pasa por
  `verifyWebhook` + `processWebhookEvent` en el navegador. Firma, idempotencia y validaciones se
  mantienen y siguen con pruebas unitarias. Sin `node:crypto` en `src/lib` (usar
  `globalThis.crypto`).
- **Cron**: solo el botón "Correr cron diario". **Reporte**: CSV descargado con `Blob` (con BOM).
- **Enlace del cliente**: en el demo solo funciona en el mismo dispositivo (los datos viven ahí).
  El panel ofrece "Ver como cliente" y la UI lo explica en una línea.

### Rutas v2 (sin segmentos dinámicos: el export estático no puede generarlos en tiempo de ejecución)

| Ruta | Antes |
|---|---|
| `/` | `/` |
| `/t/` | `/t` |
| `/t/clientes/nuevo/` | igual |
| `/t/cliente/?id=…` | `/t/clientes/[id]` |
| `/t/planes/`, `/t/reporte/` | igual |
| `/c/?token=…` | `/c/[token]` |
| `/pasarela/?session=…` | `/mock-gateway/checkout/[sessionId]` (vuelve a `/c/?token=…&pago=ok\|rechazado`) |
| `/demo/whatsapp/` | igual |

`useSearchParams` va dentro de `<Suspense>`. Enlaces con `<Link>` o `router.push` (agregan
basePath solos); para URLs absolutas, `clientLinkUrl()` de `@/lib/format`.
`MockGatewayProvider.createCheckout` devuelve `checkoutUrl` = `/pasarela/?session=<id>` (sin basePath).

### PWA

- `src/app/manifest.ts` (`dynamic = "force-static"`): name "PayCoach", short_name "PayCoach",
  `display: "standalone"`, `start_url` y `scope` = `${BASE_PATH}/`, `theme_color`,
  `background_color`, íconos PNG 192 y 512 (`purpose: "any"` y uno `"maskable"`).
- Íconos PNG en `public/icons/` (192, 512, 512 maskable) y `apple-touch-icon` 180×180: iOS no
  acepta SVG en la pantalla de inicio. Metadata: `appleWebApp` (capable, título, status bar),
  `viewport` con `themeColor` y `viewportFit: "cover"`. Respetar safe-area en iPhone.
- Service worker `public/sw.js` registrado desde el cliente (con basePath): precache del shell y
  cache-first para `/_next/static/`, red primero con respaldo de caché para HTML. Así el demo abre
  sin señal en el gimnasio. Versión de caché en una constante para invalidar.
- Componente "Instalar": en Android/Chrome usa `beforeinstallprompt`; en iPhone Safari muestra
  "Tocá Compartir → Agregar a inicio"; oculto si ya corre en modo standalone.

### Propiedad de archivos v2

- **Backend (Sonnet)**: `src/lib/**` y sus pruebas. Borra `src/app/api/**`.
- **UI (Sonnet)**: `src/app/**` (salvo api), `src/components/**`, `public/**`. Borra
  `src/app/_lib/session.ts`, todos los `actions.ts` y las rutas viejas con segmentos dinámicos.
- **Decisiones (Opus)**: contratos, `next.config.ts`, `src/lib/format.ts`, este documento.

## v3 — portada coach/cliente, panel oscuro y portal del cliente

Pedido de Diego: la app abre en una portada para elegir rol; el cliente ve algo muy minimalista;
el panel del coach se inspira en su referencia (dashboard oscuro). Agenda, rutinas y medidas son
**datos simulados** del demo (fuera del MVP del plan; sirven para la demo, no para validar).

### Rutas v3

| Ruta | Qué es |
|---|---|
| `/` | Portada: logo, una frase, dos tarjetas grandes "Soy coach" / "Soy cliente", aviso de demo e InstallPrompt |
| `/coach/` | Elegir entrenador (Andrés / Sofía) → `/t/` |
| `/cliente/` | Elegir cliente de ejemplo (`listDemoClients`) → `setActiveClientToken` → `/c/?token=…` |
| `/t/` | Panel del coach (rediseñado, ver abajo) |
| `/c/?token=…` | Portal del cliente con pestañas (rediseñado) |
| resto | igual que v2 (`/t/cliente/`, `/t/planes/`, `/t/reporte/`, `/pasarela/`, `/demo/whatsapp/`) |

La barra del demo (avanzar día, cron, reiniciar, WhatsApp simulado) pasa a un botón/hoja
"Demo" discreto para no competir con el diseño; sigue accesible en `/t/` y en la portada.

### Diseño (tokens)

Tema oscuro en toda la app. Fondo `#0B1520`; superficies `#111C2B` / `#16233A`; borde
`rgba(148,163,184,0.12)`; texto `#E2E8F0`, secundario `#94A3B8`; acento cian `#22D3EE` y teal
`#2DD4BF`; positivo `#34D399`; ámbar `#FBBF24`; rojo `#F87171`. Tarjetas `rounded-2xl`, borde
suave, sin sombras duras, mucho aire. Tipografía sans del sistema; números grandes con
`tabular-nums`. Contraste AA. Estados siempre con texto además del color. Móvil primero;
`theme_color` y `background_color` del manifest pasan a `#0B1520`.

### Panel del coach `/t/`

1. **Héroe**: "Cobrado en {mes}" con el total en el número más grande de la app, cambio % vs. el
   mes anterior a la misma altura (verde si sube, rojo si baja, "—" si null) y sparkline de
   `listMonthTotals(…, 6)`.
2. **Agenda de hoy** (`listTodayAgenda`): línea de tiempo vertical con hora, cliente, lugar,
   estado de pago del cliente (badge) y marca "Ahora" en la sesión en curso; las pasadas atenuadas.
   Vacío: "Hoy no tenés sesiones".
3. Fila de métricas compactas: anillo de % clientes al día, clientes activos, monto vencido.
4. **SINPE por confirmar** y **Pendientes** (como hoy): son el núcleo del producto y se quedan.
5. Gráfico de línea de los últimos 6 meses (SVG propio, sin dependencias, con etiquetas de mes y
   valor del punto actual; `role="img"` y `aria-label` con los valores).
Navegación: barra inferior de íconos en móvil (Panel, Clientes, Planes, Reporte); riel de íconos
a la izquierda desde `md`.

### Portal del cliente `/c/?token=…`

Arriba, ocupando el primer pantallazo: saludo corto, **próxima fecha de pago** grande (o
"Te quedan N sesiones"), estado ("Al día" / "Vence en N días" / "Vencido hace N días") y, si debe,
el botón principal de pago (mismos flujos y reglas que v2, incluido "sin pago doble": con pago en
revisión el estado dice "Pago en revisión" y no se muestra monto como deuda). Debajo, la próxima
sesión. Barra de pestañas inferior fija: **Inicio · Rutinas · Medidas · Ajustes**.
- Rutinas: tarjetas por día (nombre, días, ejercicios con prescripción y nota).
- Medidas: último peso grande con cambio vs. primera medida, mini gráfico de línea del peso,
  lista de medidas (fecha, peso, % grasa, cintura).
- Ajustes: interruptores de recordatorios de pago y de sesiones, método de pago preferido
  (solo los permitidos), y "Salir" (vuelve a la portada).

### Datos simulados (semilla v3)

- Pagos históricos de Andrés en los 5 meses anteriores con tendencia creciente
  (≈ ₡180 000 → ₡260 000) para que la sparkline y el % tengan sentido; Sofía con menos.
- Horarios: cada cliente 2–3 sesiones por semana entre 05:30 y 20:00; **cada día de la semana
  tiene al menos 3 sesiones para Andrés** (la demo se puede mostrar cualquier día).
- Rutinas: 2–3 por cliente (nombres de ejercicios en español, genéricos).
- Medidas: 5–6 mensuales por cliente, con progreso creíble (−0,5 a −1,5 kg/mes).
- Ajustes por cliente con valores por defecto.
- **Clave de almacenamiento sube a `paycoach-demo-v2`** y `STORAGE_VERSION` a 2 (los teléfonos con
  la v1 instalada se resiembran solos). **`CACHE_VERSION` del service worker sube a `v2`.**

## v4 — biblioteca de ejercicios y rutinas asignadas por el coach

El coach abre un cliente, arma una rutina eligiendo ejercicios de una biblioteca y se la asigna;
el cliente la ve en su pestaña Rutinas. Todo en el navegador, guardado en el dispositivo.

### Fuente de los ejercicios y licencia

- **free-exercise-db** (github.com/yuhonas/free-exercise-db). Los **datos JSON** están en dominio
  público (Unlicense): se pueden copiar, modificar y usar comercialmente.
- **Las imágenes del dataset NO**: su README dice que no se asuma que son de dominio público. No se
  incluye ninguna imagen ni se enlaza a ellas. La UI usa íconos propios por grupo muscular.
- Subconjunto de 104 ejercicios (equipo común, nivel principiante/intermedio, balanceado por
  músculo), traducidos al español, en `src/lib/exercises/exercises.json`, con
  `src/lib/exercises/LICENSE-free-exercise-db.txt` (texto Unlicense + origen).
- La página "Acerca de los datos" (o una nota al pie de la biblioteca) dice: "Ejercicios basados
  en free-exercise-db (dominio público)".

### Flujo del coach

- En `/t/cliente/?id=…`: sección **Rutinas** con las rutinas del cliente (editar, eliminar) y
  botón "Asignar rutina" → `/t/rutina/?cliente=…` (nueva) o `/t/rutina/?cliente=…&id=…` (editar).
- Editor de rutina, móvil primero: nombre, días (chips L M K J V S D), lista de ejercicios
  elegidos con series, repeticiones, descanso y nota, reordenar (subir/bajar) y quitar; botón
  "Agregar ejercicio" abre la biblioteca en una hoja a pantalla completa con buscador, filtros por
  músculo y equipo, y tarjetas con ícono del grupo muscular, nombre, equipo y nivel; tocar una
  tarjeta muestra instrucciones y "Agregar". Guardar → toast "Rutina asignada a {cliente}" y vuelve
  al detalle. Errores de validación junto al campo.
- Plantillas rápidas opcionales no hacen falta.

### Vista del cliente

- Pestaña Rutinas: las rutinas asignadas (las nuevas primero), cada ejercicio con ícono, nombre,
  series × repeticiones, descanso, nota del coach, y un desplegable "Cómo hacerlo" con las
  instrucciones. Las rutinas de la semilla siguen apareciendo.

### Persistencia

- `STORAGE_VERSION` → 3, clave `paycoach-demo-v3`; `CACHE_VERSION` del service worker → `v3`.
- Rutinas de la semilla pasan a usar ejercicios de la biblioteca (con `exerciseId`).

## v5 — videos de YouTube por ejercicio

- **Solo el reproductor oficial**: iframe `https://www.youtube-nocookie.com/embed/{id}` (helper
  `youTubeEmbedUrl`). Nunca descargar, recortar ni alojar videos. Sin miniaturas propias.
- **Carga al tocar**: en "Cómo hacerlo" se ve un botón "Ver video" (con canal); el iframe se crea
  solo al tocarlo (privacidad, datos móviles y modo sin conexión). Sin conexión: "El video
  necesita internet". `loading="lazy"`, `allow="accelerometer; encrypted-media; gyroscope;
  picture-in-picture"`, `allowFullScreen`, `title` con el nombre del ejercicio, contenedor 16:9.
- **Coach**: en el detalle del ejercicio de la biblioteca y en cada ejercicio del editor de rutinas,
  campo "Link de YouTube" con "Guardar video" y "Quitar". Valida con `parseYouTubeId`; error
  "Ese link no es de YouTube". Aplica a ese ejercicio en todas las rutinas del coach. Muestra el
  canal ("Agregado por el coach" o el canal precargado).
- **Precargados**: `video` en `src/lib/exercises/exercises.json`, solo para videos verificados por
  oEmbed (existen y permiten embeber) cuyo título corresponde al ejercicio; preferencia: cortos,
  en español, de canales de fitness reconocidos. Si no hay uno confiable: `null`. Se anota canal y
  título según oEmbed. Registro de verificación en `docs/videos-verificacion.md` (fecha, id,
  canal, título, ejercicio).
- **Service worker**: no cachear nada de YouTube (solo mismo origen).
- `STORAGE_VERSION` → 4 (`paycoach-demo-v4`); `CACHE_VERSION` → `v4`.

## v6 — Flexivo (rediseño de Claude Design)

La app ahora se llama **Flexivo** ("MOVE. MANAGE. EVOLVE."). Fuente visual: el canvas de
Claude Design (16 pantallas de 390 px). Fuente de producto: el documento "Flexivo: traspaso del
diseño a Claude Code". Ninguno de los dos se sube al repo (son material de trabajo de Diego);
referencias locales para los agentes en el scratchpad de la sesión (`flexivo/clean/*.html` =
código de cada pantalla sin fuentes, `flexivo/shots/*.png` = captura de cada pantalla).
**Se adapta el diseño a componentes propios; no se pega el HTML del canvas.**

El repo y la URL de GitHub Pages siguen siendo `PayCoach` (Diego ya compartió el link). Cambia
solo el nombre visible, el `<title>` y el manifest.

### Decisiones de producto (cerradas por el cliente)

- Se vende por **paquete de sesiones** con **un solo cobro** (tarjeta guardada o SINPE). No hay
  mensualidad ni suscripción.
- El **cliente agenda solo** en los espacios libres del coach. Agendar no descuenta; descuenta
  asistir (o faltar, si el ajuste "Descontar sesión si no asiste" está activo para ese cliente).
- La **racha cuenta sesiones asistidas** del paquete actual, no días. Barra de N segmentos.
- El **coach valida la asistencia** ("Asistió" / "No asistió") en su agenda y en Notificaciones.
  La marca se corrige tocando su ícono.
- **Mensajes**: banco de felicitaciones y recordatorios; la app sugiere y el coach toca "Enviar"
  (simulado: el cliente lo ve en su Inicio). Mensajes propios = PRO.
- **Cobro vencido**: avisos en la app y, si el coach lo tiene activo, WhatsApp (solo se muestra
  como ejemplo en Notificaciones; no se envía nada).
- **Coach**: filtros Al día / Pendiente / Vencido; rutinas favoritas; crear ejercicios;
  notificaciones de pagos y deudas; tarjeta Flexivo PRO (propuesta, simulada).

### Supuestos tomados (preguntas abiertas del traspaso; no bloquean)

Precios de ejemplo del diseño; una falta descuenta según el ajuste (por defecto: sí); espacios
libres fijos (6:00, 7:30, 9:00, 10:30, 16:00, 17:30, lunes a sábado) sin pantalla para editarlos;
no se puede cancelar ni reprogramar; la renovación entra directo (sin aprobación del coach); la
pregunta de asistencia aparece 10 min después de terminar (configurable); PRO = "Probalo gratis"
activa una prueba simulada.

### Qué se conserva del demo anterior (con el estilo nuevo)

Biblioteca de ejercicios (104 + 3 agregados en v6 para las rutinas del diseño: press de banca con barra, jalón al pecho, press militar con mancuernas; sin video precargado) (con buscador, filtros por músculo y equipo, íconos propios sin
fotos), videos de YouTube (v5, mismas reglas), editor de rutinas, link del cliente, pasarela
simulada con webhook firmado e idempotencia, SINPE con confirmación del coach (sin doble pago),
CSV del mes, nuevo cliente, PWA instalable y sin conexión, modo Demo con reinicio.

**Se quita**: mensualidades, recordatorios automáticos por cron, bandeja de WhatsApp simulada,
página de checkout de la pasarela (el cobro es a la tarjeta guardada, en un toque), selector de
entrenador/cliente en la portada (la demo es Andrés y su cliente Valeria; el modo Demo permite
ver como otro cliente), plan gratis/pagado por cantidad de clientes.

### Rutas (export estático; parámetros por query, sin segmentos dinámicos)

| Ruta | Pantalla del diseño |
|---|---|
| `/` | Portada animada → `/t/` o `/c/` |
| `/t/` | Coach-Panel (campana → `/t/notificaciones/`) |
| `/t/notificaciones/` | Coach-Notificaciones |
| `/t/clientes/` | Coach-Clientes (filtros; botón "Nuevo cliente" → `/t/clientes/nuevo/`) |
| `/t/clientes/nuevo/` | (sin pantalla en el diseño) nuevo cliente con paquete inicial |
| `/t/cliente/?id=` | Coach-Cliente-Detalle |
| `/t/favoritas/?cliente=` | Coach-Favoritas ("Asignar a [cliente]", "Editar", "Crear rutina nueva") |
| `/t/rutina/?cliente=&id=` · `/t/rutina/?favorita=` | Coach-Rutina-Editor (la biblioteca se abre como hoja de pantalla completa dentro del editor, para no perder lo no guardado) |
| `/t/biblioteca/` | Coach-Biblioteca para explorar, crear ejercicios y pegar links de YouTube |
| `/t/ajustes/` | Coach-Ajustes y PRO (+ enlaces a Paquetes, Mensajes, Reporte, Biblioteca) |
| `/t/ajustes/paquetes/` | (sin pantalla) paquetes que vende el coach y precio de sesión extra |
| `/t/ajustes/mensajes/` | (sin pantalla) banco de mensajes; agregar propios con PRO |
| `/t/reporte/` | (sin pantalla) total del mes y CSV |
| `/c/` (`?token=` opcional: fija el cliente activo) | Cliente-Inicio |
| `/c/rutinas/` · `/c/medidas/` · `/c/ajustes/` | Cliente-Rutinas / Medidas / Ajustes |
| `/c/agendar/` | Cliente-Agendar |
| `/c/paquete/` | Cliente-Plan (comprar o renovar, meta, sesión extra) |

Se borran `/coach/`, `/cliente/`, `/pasarela/`, `/demo/whatsapp/`, `/t/planes/`.

### Sistema visual

Tokens del traspaso, definidos una vez en `globals.css` como variables y expuestos a Tailwind.
El tema se elige por atributo en el contenedor: `data-theme="coach"` (azul marino) o
`data-theme="cliente"` (verde azulado). Mismos nombres de token en ambos temas.

| Token | Coach | Cliente |
|---|---|---|
| bg | #07151C | #0B3A46 |
| surface | #0E232C | #10495A |
| surface2 | #0B2A33 | #0D4150 |
| nav (barra inferior) | #07151C | #082C36 |
| line | #1B3A46 | #1D6577 |
| ink | #EAF6F7 | #F2FBFB |
| muted | #8FB0B8 | #A9CBD1 |
| accent | #1CC9C6 (texto acento #5BE6E2; texto sobre acento #032A2E) | #4FE0DC |
| avatar | — | #13596B |
| warn / neg | #F6C766 / #FF9A92 | igual |
| chart | #1FAFAD | #1FAFAD |

Tipografía: **Space Grotesk** (títulos y cifras) e **Inter** (resto), con `next/font/google`
(se descargan al compilar y se sirven desde el sitio). Zonas táctiles ≥ 44 px. Sin emoji ni
fotos. Logo: `public/brand/flexivo-logo.png` (horizontal) y `public/brand/flexivo-symbol.png`
(la F); íconos de la PWA generados con la F sobre #07151C. Mascota de la meta: SVG propio.

Las pantallas del demo que no están en el diseño (nuevo cliente, paquetes, mensajes, reporte,
biblioteca suelta, detalle de ejercicio con video) usan los mismos componentes y tokens.

### Datos de ejemplo (relativos a la fecha del dispositivo al cargar o reiniciar)

Coach **Andrés** (SINPE 8888-0000). Clientes (8): Valeria Mora (8 ses., ₡45.000, 5 de 8, al día,
Bajar grasa, tarjeta ••4417, rutinas Tren superior A lunes 3 ejercicios y Tren inferior jueves 5);
Daniel Quesada (12, ₡60.000, 7 de 12, al día); Mariana Solís (8, ₡45.000, 2 de 8, al día);
Lucía Campos (8, ₡45.000, 8 de 8, renovó por SINPE por confirmar); José Pablo Vargas (12,
₡60.000, 12 de 12, SINPE por confirmar); Esteban Rojas (8, ₡60.000, 8 de 8, vencido hace 2
días); Carolina Araya (8, ₡35.000, 7 de 8, vence mañana); Andrea Jiménez (10, ₡55.000, 4 de 10,
al día). Agenda de hoy: 6:00 Valeria (Pecho y espalda, 60), 7:30 Daniel (Pecho y tríceps, 60),
9:00 Mariana (Cuerpo completo, 45), 17:30 Esteban (Espalda y bíceps, 60). Paquetes a la venta:
8 ses. 2/sem 4 semanas ₡45.000 · 12 ses. 3/sem 4 semanas ₡60.000 · 10 ses. a tu ritmo
8 semanas ₡55.000 · sesión extra ₡12.000. Favoritas: Tren superior A, Tren inferior, Cuerpo
completo, Glúteos y core. Medidas de Valeria jul–dic (peso 78,9→72,4 kg; cintura 88→81;
pecho 96→98; brazo 32,5→34,5; muslo 56→57). Mariana faltó ayer (sugerencia de recordatorio).

**El total del Panel se calcula con los pagos guardados** (historial de compras de paquetes de
estos 8 clientes), no es una cifra fija: el diseño muestra ₡1.185.000 con 22 clientes, que no
cuadra con 8. Preferimos que la cifra sea coherente con la lista.

### Modo Demo (píldora "Demo")

Hoja inferior: Pagos (Simular cobro con tarjeta, Simular SINPE recibido), Pasar el tiempo (+1, +7,
+30 días), **Hora** (Hora real / Congelar a una hora, para presentar), **Ver como** (coach o un
cliente), Restablecer datos de ejemplo. Toda pantalla con datos de ejemplo lo dice ("Datos de
ejemplo").

### Almacenamiento

`STORAGE_VERSION` 6, clave `flexivo-demo-v6` (los datos v4 se ignoran). `CACHE_VERSION` del
service worker `v6`.

### Propiedad de archivos en v6

- **Backend**: `src/lib/**` excepto los contratos; pruebas `src/lib/**/*.test.ts`.
- **UI base y coach**: `src/app/globals.css`, `src/app/layout.tsx`, `src/app/manifest.ts`,
  `src/app/page.tsx`, `src/app/t/**`, `src/components/**`, `public/**`.
- **UI cliente**: `src/app/c/**` (usa los componentes de `src/components/**`; si necesita uno
  nuevo compartido, lo crea en `src/app/c/_components/`).
- **Verificación**: `e2e/**`.

## v7 — cambios pedidos por Bryan (coach)

Pedido de Diego (21 dic), con cambios que propuso Bryan después de ver la v6. Mismo estilo
Flexivo; rutinas, biblioteca y videos siguen funcionando.

### Free y PRO (simulado)

- `proTrial` = PRO activo. Se prende con "Ver Flexivo PRO" y con un interruptor **Free / Pro** en
  el modo Demo, para mostrar ambos a los coaches. Pasar a Free no borra nada: los límites solo
  aplican al crear cosas nuevas.
- Lo que es solo PRO se ve en Free con la etiqueta **"Disponible en Pro"** y no se puede usar.
- Tarjeta PRO, en orden de lo que más vende: clientes ilimitados (Free: hasta
  `FREE_CLIENT_LIMIT` = 10), personalización de la app de tus clientes, rutinas y planes
  ilimitados (Free: hasta 5 planes propios), crear tus propios ejercicios, mensajes propios,
  aviso automático por WhatsApp, historial de pesos para tus clientes.
- Supuesto: "modificaciones ilimitadas" de rutinas se interpreta como planes guardados
  ilimitados; editar rutinas existentes sigue libre en Free (limitar ediciones castiga el uso
  diario y no se puede explicar en una línea).

### Coach

1. **Paquetes**: agregar y quitar paquetes (máx. 8), editar precio de la sesión extra.
2. **PRO** con los beneficios de arriba.
3. **Mensajes automáticos en primera persona**, desde el coach ("Te extrañé ayer, Mariana…",
   "Hola Esteban, soy Andrés: tu paquete venció. Podés renovarlo desde la app.").
4. **Voseo moderno** en toda la UI y mensajes: "vos", "podés", "tenés", "agendá", "pagá"; nada
   de "tú"/"usted" ni voseo arcaico ("vos sabéis"). Revisar textos de botones, vacíos y errores.
5. **Agenda completa** en `/t/agenda/` (vista por semana con días; lista por día) y el coach
   puede **mover**, **cancelar** o **agregar** una sesión para un cliente. Acceso desde "Agenda
   de hoy → Ver agenda completa".
6. **Pestaña "Rutinas"** en la barra inferior del coach (Panel · Clientes · Rutinas · Ajustes):
   `/t/rutinas/` = sus planes de entrenamiento (las favoritas), crear/editar/borrar/asignar.
   Free: hasta 5; PRO: ilimitados.
7. **Personalización** en Ajustes (`/t/ajustes/personalizacion/`): nombre del negocio, color de
   acento (6 opciones) y frase de bienvenida, con vista previa de la app del cliente. En Free se
   ve con "Disponible en Pro" y bloqueada. Con PRO, el Inicio del cliente usa ese nombre, color y
   frase.

### Cliente

1. Franja de pago: **"Próximo pago: 18 de enero"** (vencimiento del paquete).
2. **Botón "+" en ámbar cálido** (degradado #F6C766 → #FFB37A, ícono oscuro): resalta sobre el
   verde azulado sin chocar con el resto.
3. **Medidas**: un solo gráfico grande con selector **Peso · % de grasa · Masa muscular (kg)**;
   resumen arriba (último valor y cambio desde el primero).
4. **Mascota con ánimo** (feliz, triste, celebrando, tranquilo) según su última sesión y su
   progreso, con un mensaje de motivación debajo.
5. **Peso por ejercicio + historial** (PRO del coach): en Rutinas, "Registrar peso" (kg y reps)
   y el historial de ese ejercicio con el último peso para la próxima sesión. En Free: "Disponible
   en Pro" (lo ya registrado se sigue viendo).
6. **Temporizador de descanso** por ejercicio: "Descanso 90 s" inicia una cuenta regresiva con
   anillo, pausa y reinicio; al terminar suena un tono corto (Web Audio) y vibra si el teléfono
   lo permite. Funciona sin conexión. Una sola cuenta a la vez.

### Datos de ejemplo v7

Medidas de Valeria jul→dic: peso 78,9 → 72,4 kg; % de grasa 31,5 → 27,2; masa muscular
28,1 → 29,4 kg. Valeria tiene 3 registros de peso en Press de banca (25, 27,5, 27,5 kg) y 2 en
Jalón al pecho. La demo arranca en **Free** con 8 clientes (bajo el límite de 10).

`STORAGE_VERSION` 7 (`flexivo-demo-v7`); `CACHE_VERSION` `v7`.

## v8 — reunión de Diego con Bryan (26 dic)

Fuente: mensaje de Diego y la transcripción de las 5 páginas de notas a mano de Bryan (el PDF
original no llegó a esta sesión; se trabajó con la transcripción).

### Modelo de negocio

- **Ya no hay freemium: solo existe Flexivo (lo que antes era PRO).** Se quitan el plan Free, el
  interruptor Free/Pro del modo Demo, los límites (10 clientes, 5 planes, ejercicios propios,
  mensajes propios, WhatsApp, pesos) y todas las etiquetas "Disponible en Pro".
- **3 meses gratis** para que el coach se acostumbre: Ajustes y el Panel muestran "Prueba gratis:
  quedan N días". **Administrar membresía** (Ajustes): estado (prueba/activa/vencida), días que
  quedan, precio **$19,99/mes** (en dólares, definido por Diego en v10; los cobros a clientes siguen en colones),
  guardar tarjeta (solo últimos 4, simulado), "Pagar ahora", "No renovar", historial. El modo Demo
  puede pasar el tiempo para ver la prueba terminar.
- **Límite de reagendados por cliente**: configurable en Ajustes (0–10 por mes, por defecto 2).
  Al llegar al límite, el cliente ve por qué y cuándo se renueva el cupo.

### Coach

1. **Portada** (fondo blanco): logo de Flexivo arriba a la izquierda (`flexivo-logo-dark.png`),
   formas onduladas tipo "blob" en la parte de arriba con la paleta Flexivo, **slogan centrado**
   ("Entrená, gestioná y crecé" + "MOVE. MANAGE. EVOLVE."), y abajo los dos perfiles como
   tarjetas: **Soy coach** — "Gestioná tus clientes, tu agenda y tus rutinas en un solo lugar.";
   **Soy cliente** — "Tu vida fitness en un solo lugar: tu rutina, tus sesiones y tus pagos."
   Se conserva una transición suave al entrar (reduced-motion: sin animación).
2. **Panel**: la tarjeta de cobrado del mes vuelve a tener gráfico (barras de los últimos 6 meses
   con el mes actual resaltado). Al tocarla → **`/t/cobros/`**: tarjetas de estadística (este
   mes, mes anterior con %, promedio 6 meses, pagos del mes), línea de tendencia de 12 meses,
   barras por método (tarjeta/SINPE), lista de meses; al tocar un mes, sus pagos y
   **"Descargar CSV"** de ese mes.
3. **Agenda**: sesiones que ya pasaron y están marcadas se **compactan** a una fila de una línea
   (hora · cliente · ícono de asistencia); se expanden al tocarlas. Las sin marcar siguen grandes.
4. **Mensajes**: "Otro mensaje" abre una hoja con las plantillas de ese tipo: elegir una para la
   sugerencia, y quitar/volver a mostrar cada una de la rotación (no se puede ocultar la última).
5. (cliente, abajo)
6. **Tipo de ejecución** al prescribir: Series, Superserie, Biserie, Triserie, Dropset,
   Pirámide, Circuito (con ayuda corta). Superserie/biserie/triserie/circuito agrupan ejercicios
   consecutivos con la misma letra (A, B…) y se muestran unidos con una barra lateral.
7. **Progreso del cliente**: en el detalle del cliente, sección "Progreso" → gráficos por
   ejercicio con pesos (línea), series y repeticiones de lo que registró el cliente, mejor marca.
8. **Barra inferior del coach**: Panel · Agenda · Clientes · Rutinas · Ajustes.
9. **Rutinas más orgánicas** (coach y cliente): tarjetas más limpias, chips de tipo de ejecución,
   menos cajas dentro de cajas, acciones claras.
10. **Paquetes**: lista (ej. "8 sesiones · 2 por semana · 4 semanas" + precio) y al tocar → hoja
    "Editar paquete" con selector **Por semana / A tu ritmo**, Sesiones, Por semana, Semanas de
    vigencia, Precio, **Guardar** y **Quitar**. "Agregar paquete" abre la misma hoja vacía.
11. **Logo del coach** (Personalización): subir imagen (png/jpeg/webp); se reduce en el navegador
    a ≤ 256 px y ≤ 150 KB y se guarda local. Se muestra pequeño (≈ 24 px, opacidad suave) en una
    esquina de los gráficos (cobros, progreso de rutinas, medidas) sin tapar datos.
12. **Administrar membresía** (arriba).
13. **Fondo blanco** en toda la app con la paleta Flexivo.

### Cliente

5. **Reagendar**: en "Tus sesiones", cada sesión futura sin marcar tiene "Reagendar" → elegir
   otro espacio libre (mismo selector de Agendar) → confirma. Muestra "Te quedan N cambios este
   mes". Al llegar al límite: "Ya reagendaste 2 sesiones este mes, el máximo que permite Andrés.
   Se renueva el 1 de enero."
- Registrar peso agrega **series** opcional; el historial lo muestra.

### Sistema visual v8 (claro)

Ambos lados en claro; se mantiene `data-theme` para matices:

| Token | Valor |
|---|---|
| bg | #FFFFFF |
| surface | #F3F8F8 |
| surface2 | #E7F1F2 |
| nav | #FFFFFF (borde superior `line`) |
| line | #DCE8EA |
| ink | #07151C |
| muted | #4F6B73 |
| accent (fondos) | #1CC9C6 con texto `on-accent` #032A2E |
| accent-ink (texto/íconos acento sobre blanco) | #097370 (AA también sobre surface2) |
| warn (texto) / neg (texto) | #8A5F00 / #C2413B (fondos tenues: 12% del color) |
| chart | #0FA3A0 |
| hero coach (tarjeta de cobrado) | #07151C con texto claro y acento #1CC9C6 |
| hero cliente (tarjeta de meta) | #0B3A46 con texto claro |

Contraste AA para texto normal. Sombras suaves (no bordes duros). Los colores de
personalización del coach se aplican como acento del cliente, verificando contraste.

### Datos y almacenamiento

`STORAGE_VERSION` 8 (`flexivo-demo-v8`), `CACHE_VERSION` `v8`. Prueba de membresía empieza el
día que se siembra (quedan 90 días aprox.). Valeria con registros de peso con series en 3
ejercicios (para que el progreso del coach tenga datos). Nueva sesión de Valeria la semana que
viene para poder reagendar.

## v9 — ronda corta de Diego (26 dic)

1. **Bloquear días** (coach): en `/t/agenda/` botón "Bloquear días" → hoja con rango Desde/Hasta
   (o un solo día) y motivo opcional con atajos "Feriado" / "Vacaciones". Los días bloqueados se
   ven en la tira de la semana (rayado/atenuado con candado) y al abrir el día: "Bloqueado ·
   Feriado" con "Desbloquear". Si hay sesiones agendadas en esos días, la hoja avisa "Tenés 2
   sesiones esos días; movelas o cancelalas" con enlace a cada una (no se cancelan solas).
   Clientes: esos días no ofrecen espacios en Agendar ni Reagendar (el día aparece atenuado con
   "Andrés no atiende ese día (motivo)" y en la tira "No atiende"). Lista de días bloqueados próximos también en Ajustes >
   "Días bloqueados". Semilla: 1 de enero bloqueado como "Feriado".
2. **Rutinas del coach como las del cliente**: `/t/rutinas/`, favoritas y detalle de rutinas del
   cliente usan el mismo lenguaje visual que `/c/rutinas/` (tarjetas numeradas, chips de tipo de
   ejecución, grupos con barra lateral, "4 × 8 · 90 s", acciones en una fila de íconos con
   texto: Editar, Asignar, Borrar). El editor mantiene sus controles pero con ese estilo.
   Componentes compartidos en `src/components/routine/` usados por ambos lados.
3. **SINPE de solo lectura**: el cliente ya no edita números SINPE (se quita la fila editable de
   Ajustes). En Pagar con SINPE se muestra el número del coach grande, con nombre y monto, y
   botón **"Copiar número"** (portapapeles; toast "Número copiado"; sin portapapeles, el número
   queda seleccionable). También "Copiar monto".
4. **Comprobante de SINPE**: después de hacer el SINPE, el cliente **sube la foto del
   comprobante** (input file image/*, con cámara en el teléfono) → vista previa → "Enviar
   comprobante". La referencia pasa a opcional. Se reduce en el navegador a ≤ 1280 px y
   ≤ 300 KB. Sirve para paquetes y para la sesión extra. El coach ve una miniatura en "SINPE por
   confirmar" (Panel y cliente); al tocarla se abre a pantalla completa para comparar antes de
   Confirmar / No llegó. Semilla: un SINPE pendiente con comprobante de ejemplo generado (imagen
   de muestra hecha en SVG/canvas que diga "Comprobante de ejemplo", nunca un comprobante real).

`STORAGE_VERSION` 9 (`flexivo-demo-v9`), `CACHE_VERSION` `v9`.

5. **El coach registra mediciones** (pedido después): en el detalle del cliente, sección
   "Medidas" con el gráfico (mismo selector Peso / % de grasa / Masa muscular), última medición y
   botón "Registrar medición" → hoja con fecha (hoy por defecto) y los 3 valores (precargados con
   la última medición para cambiar solo lo nuevo) → Guardar. Lista de mediciones con borrar.
   Se reflejan en `/c/medidas/` del cliente. Un punto por mes en el gráfico (la última del mes);
   una medición el mismo día reemplaza a la anterior.

## v10 — ronda corta de Diego (26 dic)

1. **Ícono de la pantalla de inicio con fondo blanco**: `public/icons/*` y `apple-touch-icon.png`
   regenerados con la F de Flexivo sobre blanco (maskable con más margen). Manifest ya en blanco.
2. **Portada**: el logo de Flexivo grande y centrado (≈ 240 px de ancho a 390 px de pantalla),
   arriba del slogan, sobre las formas onduladas; ya no en la esquina.
3. **Horario fijo** (coach): en el detalle del cliente, sección "Horario fijo" → "Reservar
   horario" → hoja con día de la semana (de los días laborables) y hora (de los espacios del
   coach) → Guardar. Lista con quitar. Máximo: sesiones por semana del paquete (3 si es "a tu
   ritmo"). Ese día y hora deja de ofrecerse a los demás clientes en Agendar y Reagendar; al
   dueño se le ofrece destacado ("Tu horario fijo"). En la agenda del coach se ve una etiqueta
   "Fijo · Valeria" en los espacios reservados que no tienen sesión. El coach puede mover o
   agregar sesiones ahí igual. En Inicio del cliente: "Tu horario fijo: Lun y Vie · 6:00 a. m.".
   Ajustes del coach: "Horarios fijos" con la lista de todos. Semilla: Valeria Lun y Vie 6:00,
   Daniel Mar y Jue 7:30.
   **El horario fijo agenda solo** (decisión de Diego):
   - Crea sesiones sin marcar en cada fecha que coincida, desde hoy (si la hora no pasó) hasta el
     vencimiento del paquete pagado y como máximo 4 semanas, sin pasar las que quedan por
     agendar. Nunca dos el mismo día y hora para el mismo cliente.
   - Los días bloqueados se saltan sin gastar sesión (si se bloquea un día ya agendado, la
     sesión automática se quita; al desbloquear vuelve).
   - Una falta se marca como cualquier sesión (descuenta según el ajuste) y el horario sigue.
   - Sin paquete pagado, vencido o agotado deja de agendar; al renovar retoma solo.
   - Si se cancela o se reagenda una sesión, esa fecha no se vuelve a crear.
   - Quitar el horario fijo cancela sus sesiones automáticas futuras sin marcar.
   - Se muestran con la etiqueta "Fijo". La fila tenue "Fijo · Nombre" de la agenda queda solo
     cuando ese día no hay sesión en el espacio.
   - Semilla: Valeria va lunes y jueves (los días de sus sesiones y rutinas, no viernes); sus
     fechas posteriores a la próxima quedan libres para que le falte agendar 1 sesión.

4. **Sugerencia de quitar el horario fijo**: con 2 faltas seguidas ("No asistió") en sesiones de
   su horario fijo (una asistencia reinicia la cuenta), el Panel, Notificaciones y el detalle del
   cliente muestran "Mariana faltó 2 veces seguidas a su horario fijo (Vie 9:00 a. m.). ¿Le quitás
   el horario fijo para que busque su espacio?" con **Quitar horario fijo** (quita todos, con
   confirmación) y **Mantener** (se oculta hasta otras 2 faltas seguidas). No se quita solo.
   Semilla: Mariana con horario fijo a las 9:00 y sus 2 últimas sesiones de ese horario sin
   asistir. Pendiente (opcional): avisarle al cliente que se le quitó.

`STORAGE_VERSION` 10 (`flexivo-demo-v10`), `CACHE_VERSION` `v10`.

## v11 — tiempo límite para reagendar (26 dic)

- El coach define en Ajustes **"Límite para reagendar"**: Sin límite / 2 / 4 / 6 / 12 / 24 / 48
  horas antes de la sesión. Por defecto **12 horas**. Texto de ayuda: "Pasado este tiempo, tus
  clientes no pueden mover la sesión desde la app."
- Cliente: en cada sesión de "Tus sesiones" que todavía se puede mover, el botón "Reagendar"
  muestra debajo "Podés moverla hasta el jue 24, 6:00 p. m.". Pasado el límite, el botón no
  lleva a elegir horario: muestra el motivo ("Ya no podés reagendar esta sesión: Andrés pide
  hacerlo con al menos 12 horas de anticipación.") y un botón **"Escribirle a Andrés"** que abre
  WhatsApp (wa.me) con un mensaje armado ("Hola Andrés, tengo un imprevisto con mi sesión del
  jue 24 a las 6:00 a. m."). En la demo el enlace se abre igual (no se envía nada solo).
- El límite no gasta cupo de reagendados. El coach puede mover sesiones sin límite.
- Si la sesión cuenta como falta o no lo decide el coach al marcar asistencia (no cambia).
- Semilla: límite 12 h. `STORAGE_VERSION` 11, `CACHE_VERSION` `v11`.
