# Flexivo beta — plan para pasar del demo a usuarios reales

Objetivo: Bryan y 1 o 2 coaches más, con unos 2 clientes reales cada uno, usando Flexivo para
encontrar bugs y mejoras. Pre-producción, plan gratis de Supabase. El demo del link actual queda
como está mientras tanto.

Documentos: `REGLAS.md` (reglas de agenda y cobro + 32 preguntas abiertas), `SEGURIDAD.md`
(modelo de seguridad y pruebas de RLS), `PRIVACIDAD.md` (borrador Ley 8968).

## Qué cambia y qué no

| | Demo (hoy) | Beta |
|---|---|---|
| Datos | `localStorage` de cada teléfono | Postgres en Supabase, con RLS |
| Usuarios | Tocar "Soy coach / Soy cliente" | Código de 6 dígitos al correo (sin contraseñas) |
| Clientes | Datos de ejemplo | El coach los crea y los invita con un link de un solo uso |
| Reglas (cupos, precios, agenda) | Corren en el navegador | Corren en el servidor (funciones de Postgres) |
| Comprobantes SINPE y logos | En el teléfono | Supabase Storage (el coach ve el comprobante en su teléfono) |
| Horario fijo y vencimientos | Se calculan al abrir la app | Tarea programada diaria (`pg_cron`) + al abrir |
| Pago con tarjeta | Simulado | **Apagado** (no se muestra) |
| WhatsApp automático | Simulado | **Apagado**; los botones "Escribirle" abren WhatsApp con el mensaje armado |
| SINPE con comprobante | Simulado | **Real**: el cliente sube la foto, el coach confirma |
| Membresía del coach | Simulada | Solo se muestra la prueba de 3 meses; no se cobra en la beta |
| Modo Demo, reloj de la demo | Sí | No (solo en el sitio del demo) |
| Hosting | GitHub Pages | GitHub Pages (o Cloudflare Pages) con `flexivocr.com` |

## Arquitectura

- **Frontend**: la misma app Next.js exportada como sitio estático. Habla directo con Supabase
  con la clave anónima (pública por diseño) y la sesión del usuario. No hay servidor propio.
- **Supabase**: Auth (código al correo), Postgres con RLS, Storage, `pg_cron`.
- **Lógica de negocio**: funciones RPC `security definer` en Postgres (agendar, reagendar,
  reportar/confirmar SINPE, marcar asistencia, horario fijo, vencimientos). Así la regla es la
  misma para todos y nadie la salta desde el navegador.
- **Dos sitios**: `flexivocr.com` (beta, con usuarios) y el demo actual en su link (datos de
  ejemplo, para mostrar a coaches nuevos). Mismo código, un interruptor de compilación elige el
  "backend": `demo` (localStorage) o `supabase`.

### Hosting: recomendación

**GitHub Pages con `flexivocr.com`** alcanza: es gratis, ya funciona y el sitio es estático.
Diego compra el dominio, crea el registro `CNAME` (o los `A` de GitHub) y lo pone en Settings →
Pages con "Enforce HTTPS". Alternativa si más adelante hacen falta cabeceras de seguridad propias
(CSP estricta, HSTS preload): **Cloudflare Pages**, también gratis, permite definirlas; GitHub
Pages no. Para la beta no es bloqueante.

### Login por código al correo

- Pantalla: correo → código de 6 dígitos → adentro. Sin contraseñas que olvidar.
- **Hace falta un SMTP propio**: el correo incluido en Supabase tiene un límite muy bajo y es solo
  para pruebas. Recomendación: Resend o Brevo (plan gratis), con SPF y DKIM en `flexivocr.com`.
- La plantilla del correo en español y voseo; en Supabase: URL del sitio y redirecciones
  permitidas solo a `https://flexivocr.com`.

### Invitación del coach al cliente

1. El coach crea al cliente (nombre, WhatsApp, opcional correo).
2. "Invitar" genera un link `https://flexivocr.com/c/unirse/?t=…` (7 días, un uso) y abre
   WhatsApp con un mensaje armado para mandárselo.
3. El cliente abre el link, pone su correo, recibe el código, acepta el aviso de privacidad y
   queda unido a su coach.

### Almacenamiento

- `receipts` (privado): la foto del comprobante, reducida en el teléfono a ≤ 300 KB.
- `logos` (lectura pública): logo del coach, ≤ 150 KB.
- Plan gratis: 1 GB. Con ~10 clientes y un comprobante por mes cada uno, sobra por años.

### Tareas programadas (`pg_cron`, en Supabase)

- Cada día a las 00:05 de Costa Rica: materializar horario fijo (4 semanas), marcar paquetes
  vencidos, calcular sugerencias (2 faltas seguidas), vencer invitaciones.
- Además, las mismas funciones corren al abrir la app, para que no dependa solo de la tarea.

## Lo mínimo de la Ley 8968 (ver `PRIVACIDAD.md`)

- Pantalla de consentimiento antes de usar la app, con aceptación explícita (se guarda en la
  tabla `consents` con la versión del aviso).
- Aviso de privacidad simple, en una página.
- Forma de pedir acceso, corrección o borrado de los datos (correo de contacto).
- **Revisión por un abogado antes de abrir a usuarios reales**: lo que escribí es un borrador
  técnico, no asesoría legal.

## Fases (estimación con el mismo flujo de 3 agentes)

1. **Decisiones** (Diego y Bryan): responder las preguntas "Alta" de `REGLAS.md`, crear el
   proyecto de Supabase y el SMTP, comprar el dominio, revisar `SEGURIDAD.md` y `PRIVACIDAD.md`.
2. **Base de datos completa**: el resto de las RPC de negocio con sus pruebas (pgTAP o el mismo
   estilo de `10_rls_test.sql`), CI que corre las pruebas de RLS en cada cambio.
3. **App sobre Supabase**: hoy `src/lib/services.ts` es síncrono (lee `localStorage`); con
   Supabase todo pasa a asíncrono. Se reemplaza la capa `services` por una que lee de Supabase y
   mantiene una caché local para que las pantallas casi no cambien. Es el trabajo más grande.
4. **Login, invitación, consentimiento, aviso de privacidad, Storage.**
5. **Beta cerrada**: Bryan + 2 coaches, 2 clientes cada uno, 2–3 semanas. Formulario de
   reporte de bugs dentro de la app y una revisión semanal.

## Lo que Diego tiene que decidir o hacer

Ver el resumen enviado y la sección "Riesgos y temas para decidir" de `SEGURIDAD.md`.
