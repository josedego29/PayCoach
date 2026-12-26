# Flexivo beta — modelo de seguridad y RLS

Para revisión de Diego. El esquema está en `supabase/migrations/20261226000001_init.sql` y las
pruebas en `supabase/tests/10_rls_test.sql` (**75 chequeos, todos pasan** contra PostgreSQL 16
local con una imitación mínima de `auth` y `storage`: `supabase/tests/00_local_shim.sql`).

Correrlas: `PGHOST=<socket> PGPORT=<puerto> supabase/tests/run_local.sh`.
Pendiente: correrlas también contra un proyecto Supabase real (rama de desarrollo) cuando exista,
porque la imitación local no reproduce todo `storage` ni GoTrue.

## Actores

| Actor | Cómo entra | Qué puede |
|---|---|---|
| `anon` | Sin sesión | **Nada** en `public` ni en `storage` privado. Solo el sitio estático y el login. |
| Coach | Código al correo, y su correo está en `beta_coach_allowlist` | CRUD de sus datos y los de sus clientes (`trainer_id = auth.uid()`). Lee su membresía, no la escribe. |
| Cliente | Código al correo + aceptar invitación del coach (token de un solo uso) | **Leer** lo suyo y la configuración pública de su coach. Escribir solo: sus pesos (tabla) y preferencias, "me gusta", reportar SINPE, agendar/reagendar (por RPC con reglas). |
| Servidor | `service_role` (nunca en el navegador ni en el repo) | Tareas programadas, cobros de membresía, alta en la allowlist. |

## Decisiones de diseño

1. **RLS en todas las tablas, con `FORCE`**, y `revoke all` a `anon`/`authenticated` antes de dar
   permisos explícitos tabla por tabla (y por columna donde hace falta).
2. **Aislamiento por coach con FK compuesta**: toda tabla hija tiene `(client_id, trainer_id)`
   apuntando a `clients(id, trainer_id)`. Aunque una política tuviera un error, la base no acepta
   una sesión, pago o rutina de Andrés colgada de un cliente de Bea.
3. **El cliente no escribe estado de negocio en tablas.** Paquetes, pagos, sesiones, cupos y
   medidas solo cambian por funciones `security definer` que validan las reglas en el servidor.
   En el demo esas reglas corren en el navegador; en la beta, todo lo que toque dinero, cupos o
   agenda corre en Postgres. (Ver `REGLAS.md` §10.)
4. **Nadie se vuelve coach por registrarse.** El trigger `handle_new_user` solo crea coach si el
   correo está en la allowlist (que solo edita el equipo).
5. **Invitaciones**: token aleatorio de 192 bits, se guarda solo su SHA-256, vence en 7 días, un
   solo uso, una vigente por cliente. Una cuenta de coach no puede aceptarlas.
6. **Membresía**: el coach no tiene `insert/update` sobre `memberships` ni `membership_charges`.
7. **Cliente archivado** pierde acceso a todo de inmediato (las funciones de identidad lo excluyen).
8. **Storage**: `receipts` privado (`{trainer}/{cliente}/archivo`, ≤ 300 KB, jpeg/png/webp): sube
   el cliente solo en su carpeta, leen el cliente y su coach, borra solo el coach. `logos` de
   lectura pública (no es dato personal) y escritura solo del coach en su carpeta.
9. **Sin datos de tarjeta**: en la beta no hay pago con tarjeta; se quita incluso el "últimos 4"
   del cliente que tenía el demo.
10. Funciones `security definer` con `search_path = ''` y nombres calificados; `execute` revocado
    a `public`/`anon`.
11. Las políticas usan `(select auth.uid())` para que Postgres lo evalúe una vez por consulta.

## Lo que prueban los 75 chequeos

- `anon` no lee nada ni puede aceptar invitaciones.
- Solo los correos de la allowlist quedan como coach; el coach nuevo arranca con 3 meses de prueba.
- Coach A no ve ni toca clientes, pagos, sesiones, ofertas, plantillas, pesos ni comprobantes de
  coach B; no puede crear clientes a nombre de B, agendar clientes de B, mover un cliente a B,
  pasar sus ajustes a B, cambiar su id, ni asignar a mano el usuario de un cliente.
- El coach no puede activarse la membresía, inventarse cobros, leer/escribir la allowlist ni leer
  el hash de las invitaciones. No se pueden cruzar dos sesiones del mismo coach (exclusión GiST).
- El cliente ve solo lo suyo; no puede editar su paquete, crear pagos, agendarse directo,
  marcarse asistencia, editar su ficha, cambiar ajustes del coach, escribir medidas, colgar pesos
  en otro coach o cliente, editar mensajes, cambiar preferencias ajenas, subir comprobantes en
  carpetas ajenas, borrar comprobantes, subir logos ni crear invitaciones.
- Invitación: token falso no sirve; el bueno funciona una vez; usada no se reusa; quien la acepta
  ve sus datos pero no los de otros clientes del mismo coach.

## Riesgos y temas para decidir

1. **Reenvío del link de invitación**: quien tenga el link (7 días, un uso) queda como ese
   cliente. Opción más estricta: exigir que el correo de la sesión coincida con el que cargó el
   coach. Lo dejé sin esa exigencia porque muchos coaches solo tienen el WhatsApp del cliente.
2. **Correo de los códigos**: el SMTP incluido en Supabase tiene un límite muy bajo y solo
   está pensado para pruebas. Para la beta hace falta un SMTP propio (por ejemplo Resend o
   Brevo, con plan gratis) y configurar SPF/DKIM del dominio.
3. **Datos de salud**: peso, % de grasa y masa muscular son datos sensibles. Están protegidos por
   RLS y cifrado en reposo de Supabase, pero el acceso del equipo con `service_role` también es
   acceso: conviene definir quién del equipo lo tiene y registrar cuándo se usa.
4. **Rutas de storage**: las políticas convierten partes de la ruta a `uuid`; una ruta mal
   formada hace fallar la consulta en vez de filtrarla. Solo se pueden crear rutas válidas desde
   la app, pero conviene validar con expresión regular antes del `::uuid` en la versión final.
5. **Las RPC de negocio aún no están escritas** (agendar, reagendar, reportar y confirmar SINPE,
   marcar asistencia, horario fijo, vencimientos). Son donde vive la lógica sensible y van con
   sus propias pruebas en la fase de construcción.
6. **Clave anónima pública**: va en el sitio (es pública por diseño). La seguridad depende 100 %
   de RLS; por eso las pruebas tienen que correr en CI en cada cambio del esquema.
