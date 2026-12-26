-- =====================================================================================
-- Flexivo beta — esquema inicial y políticas RLS
--
-- Principios de seguridad (ver docs/beta/SEGURIDAD.md):
--  1. Toda tabla del esquema public tiene RLS activado y FORCE (también para el dueño).
--  2. anon no tiene acceso a nada. authenticated solo lo que las políticas permiten.
--  3. Aislamiento por coach: cada fila de negocio lleva trainer_id; las filas hijas lo
--     amarran con FK compuesta (client_id, trainer_id) → un coach no puede colgar datos
--     de un cliente ajeno ni "mover" un cliente a otro coach.
--  4. El cliente NUNCA escribe dinero, cupos, paquetes ni sesiones directo en tablas:
--     solo por funciones RPC (security definer) que validan las reglas en el servidor.
--     Las únicas escrituras directas del cliente: sus registros de peso.
--  5. La membresía del coach (lo que nos paga a nosotros) solo la escribe el servidor.
--  6. Nadie se vuelve coach por registrarse: solo correos en beta_coach_allowlist.
--  7. Los tokens de invitación se guardan como hash SHA-256, nunca en claro.
--  8. Nunca se guardan datos de tarjeta (ni siquiera los últimos 4 de clientes en la beta).
-- =====================================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

/** "Hoy" en Costa Rica (UTC-6, sin horario de verano). */
create or replace function public.cr_today() returns date
  language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Costa_Rica')::date
$$;

-- ---------------------------------------------------------------------------
-- Coaches
-- ---------------------------------------------------------------------------

/** Correos autorizados a ser coach en la beta. Solo los edita el equipo (service role). */
create table public.beta_coach_allowlist (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);

create table public.trainers (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  title text not null default 'Entrenador personal' check (char_length(title) <= 60),
  sinpe_phone text check (sinpe_phone ~ '^[0-9]{4}-[0-9]{4}$'),
  whatsapp_phone text check (whatsapp_phone ~ '^[0-9]{4}-[0-9]{4}$'),
  created_at timestamptz not null default now()
);

create table public.trainer_settings (
  trainer_id uuid primary key references public.trainers (id) on delete cascade,
  ask_attendance_after_min smallint not null default 30 check (ask_attendance_after_min between 0 and 240),
  deduct_on_no_show boolean not null default true,
  whatsapp_on_overdue boolean not null default false,
  business_name text check (char_length(business_name) between 2 and 30),
  accent text not null default 'turquesa'
    check (accent in ('turquesa', 'verde', 'azul', 'violeta', 'coral', 'ambar')),
  welcome text check (char_length(welcome) <= 80),
  logo_path text,
  free_slot_times time[] not null default '{06:00,07:30,09:00,10:30,16:00,17:30}',
  work_days smallint[] not null default '{1,2,3,4,5}'
    check (work_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  session_minutes smallint not null default 60 check (session_minutes between 15 and 180),
  client_reschedules_per_month smallint not null default 2 check (client_reschedules_per_month between 0 and 10),
  reschedule_cutoff_hours smallint not null default 12 check (reschedule_cutoff_hours in (0, 2, 4, 6, 12, 24, 48)),
  hidden_template_ids uuid[] not null default '{}',
  extra_session_price_crc integer not null default 12000 check (extra_session_price_crc between 1000 and 200000)
);

/** Membresía de Flexivo del coach. Solo la escribe el servidor (cobros, prueba). */
create table public.memberships (
  trainer_id uuid primary key references public.trainers (id) on delete cascade,
  status text not null default 'prueba' check (status in ('prueba', 'activa', 'vencida')),
  trial_started_on date not null default public.cr_today(),
  trial_ends_on date not null default (public.cr_today() + interval '3 months')::date,
  price_usd numeric(6, 2) not null default 19.99,
  next_charge_on date,
  cancel_at_period_end boolean not null default false
);

create table public.membership_charges (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  charged_on date not null,
  amount_usd numeric(6, 2) not null check (amount_usd > 0),
  status text not null check (status in ('pagado', 'fallido'))
);

-- ---------------------------------------------------------------------------
-- Clientes e invitaciones
-- ---------------------------------------------------------------------------

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  /** Usuario de Supabase del cliente; null hasta que acepta la invitación. */
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 2 and 60),
  email text check (email = lower(email)),
  whatsapp text check (whatsapp ~ '^\+506[0-9]{8}$'),
  goal text check (goal in ('bajar_grasa', 'ganar_musculo', 'tonificar', 'salud', 'rendimiento')),
  /** null = usa el ajuste del coach. */
  deduct_on_no_show boolean,
  payment_reminders boolean not null default true,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, trainer_id),
  unique (trainer_id, user_id)
);
create index on public.clients (user_id);

create table public.client_invites (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  token_sha256 bytea not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);

/** Consentimiento (Ley 8968). Una fila por usuario y versión del aviso aceptada. */
create table public.consents (
  user_id uuid not null references auth.users (id) on delete cascade,
  policy_version text not null check (char_length(policy_version) <= 20),
  accepted_at timestamptz not null default now(),
  primary key (user_id, policy_version)
);

-- ---------------------------------------------------------------------------
-- Paquetes y pagos
-- ---------------------------------------------------------------------------

create table public.package_offers (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  sessions smallint not null check (sessions between 1 and 60),
  /** null = "a tu ritmo". */
  per_week smallint check (per_week between 1 and 7),
  weeks smallint not null check (weeks between 1 and 26),
  price_crc integer not null check (price_crc between 1000 and 2000000),
  sort smallint not null default 0
);
create index on public.package_offers (trainer_id);

/** Paquete comprado (copia de la oferta al momento de comprar). */
create table public.client_packages (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  sessions smallint not null check (sessions between 1 and 120),
  per_week smallint check (per_week between 1 and 7),
  weeks smallint not null check (weeks between 1 and 26),
  price_crc integer not null check (price_crc >= 0),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  state text not null check (state in ('pagado', 'pendiente_sinpe')),
  created_at timestamptz not null default now(),
  unique (id, trainer_id),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);
create index on public.client_packages (client_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  package_id uuid,
  kind text not null check (kind in ('paquete', 'sesion_extra')),
  amount_crc integer not null check (amount_crc > 0),
  method text not null check (method in ('card', 'sinpe')),
  status text not null check (status in ('pending_confirmation', 'paid', 'rejected')),
  reference text not null default '' check (char_length(reference) <= 40),
  /** Ruta en el bucket privado "receipts": {trainer_id}/{client_id}/{uuid}.jpg */
  receipt_path text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade,
  foreign key (package_id, trainer_id) references public.client_packages (id, trainer_id) on delete set null (package_id)
);
create index on public.payments (trainer_id, status);
create index on public.payments (client_id);

-- ---------------------------------------------------------------------------
-- Agenda
-- ---------------------------------------------------------------------------

create table public.blocked_days (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  day date not null,
  reason text check (char_length(reason) <= 40),
  unique (trainer_id, day)
);

create table public.recurring_slots (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  unique (trainer_id, weekday, start_time),
  unique (id, trainer_id),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);

/** Fechas que el horario fijo no debe volver a crear (cancelada o movida). */
create table public.recurring_skips (
  recurring_slot_id uuid not null references public.recurring_slots (id) on delete cascade,
  day date not null,
  primary key (recurring_slot_id, day)
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  /** null = plan propio del coach (favorita/plantilla). */
  client_id uuid,
  name text not null check (char_length(name) between 1 and 60),
  weekdays smallint[] not null default '{}' check (weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  /** [{exerciseId, technique, group, sets, reps, restSec, note}], validado por la app y por check de tipo. */
  exercises jsonb not null default '[]' check (jsonb_typeof(exercises) = 'array'),
  from_template_id uuid references public.routines (id) on delete set null,
  unique (id, trainer_id),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);
create index on public.routines (trainer_id, client_id);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  package_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  title text not null default '' check (char_length(title) <= 60),
  routine_id uuid,
  status text not null default 'activa' check (status in ('activa', 'cancelada')),
  attendance text not null default 'sin_marcar' check (attendance in ('sin_marcar', 'asistio', 'no_asistio')),
  deducted boolean not null default false,
  recurring_slot_id uuid,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '4 hours'),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade,
  foreign key (package_id, trainer_id) references public.client_packages (id, trainer_id) on delete set null (package_id),
  foreign key (routine_id, trainer_id) references public.routines (id, trainer_id) on delete set null (routine_id),
  foreign key (recurring_slot_id, trainer_id) references public.recurring_slots (id, trainer_id) on delete set null (recurring_slot_id),
  /** Un coach no puede tener dos sesiones activas que se crucen. */
  exclude using gist (trainer_id with =, tstzrange(starts_at, ends_at) with &&) where (status = 'activa')
);
create index on public.sessions (client_id, starts_at);

create table public.reschedule_log (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete set null,
  at timestamptz not null default now()
);
create index on public.reschedule_log (client_id, at);

-- ---------------------------------------------------------------------------
-- Ejercicios, progreso y mensajes
-- ---------------------------------------------------------------------------

/** Ejercicios propios del coach (la biblioteca base viene en la app, CC0). */
create table public.custom_exercises (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  muscle text not null,
  equipment text,
  instructions text check (char_length(instructions) <= 1000),
  youtube_id text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$')
);

/** Video elegido por el coach para un ejercicio de la biblioteca base. */
create table public.exercise_videos (
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  exercise_id text not null check (char_length(exercise_id) <= 80),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  primary key (trainer_id, exercise_id)
);

create table public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  exercise_id text not null check (char_length(exercise_id) <= 80),
  day date not null default public.cr_today(),
  kg numeric(5, 1) not null check (kg between 0.5 and 500),
  reps smallint check (reps between 1 and 100),
  sets smallint check (sets between 1 and 20),
  created_at timestamptz not null default now(),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);
create index on public.weight_logs (client_id, exercise_id, day);

create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  day date not null,
  peso numeric(4, 1) not null check (peso between 20 and 300),
  grasa numeric(3, 1) not null check (grasa between 3 and 70),
  musculo numeric(4, 1) not null check (musculo between 10 and 120),
  unique (client_id, day),
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);

/** Plantillas de mensajes: trainer_id null = banco de Flexivo (solo lectura). */
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid references public.trainers (id) on delete cascade,
  kind text not null check (kind in ('felicitacion', 'recordatorio')),
  body text not null check (char_length(body) between 5 and 300)
);

create table public.sent_messages (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null,
  client_id uuid not null,
  body text not null check (char_length(body) between 1 and 300),
  sent_at timestamptz not null default now(),
  liked boolean not null default false,
  foreign key (client_id, trainer_id) references public.clients (id, trainer_id) on delete cascade
);
create index on public.sent_messages (client_id, sent_at);

-- ---------------------------------------------------------------------------
-- Funciones de identidad para las políticas
-- (security definer + search_path vacío; leen tablas sin pasar por RLS para no recursar)
-- ---------------------------------------------------------------------------

/** true si el usuario actual es el coach tid. */
create or replace function public.is_my_trainer_id(tid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select tid is not null and tid = (select auth.uid())
     and exists (select 1 from public.trainers t where t.id = tid)
$$;

/** true si el usuario actual es el cliente cid (invitación aceptada y no archivado). */
create or replace function public.is_my_client_id(cid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clients c
    where c.id = cid and c.user_id = (select auth.uid()) and not c.archived
  )
$$;

/** true si el usuario actual es cliente (activo) del coach tid. */
create or replace function public.is_client_of(tid uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clients c
    where c.trainer_id = tid and c.user_id = (select auth.uid()) and not c.archived
  )
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'beta_coach_allowlist', 'trainers', 'trainer_settings', 'memberships', 'membership_charges',
    'clients', 'client_invites', 'consents', 'package_offers', 'client_packages', 'payments',
    'blocked_days', 'recurring_slots', 'recurring_skips', 'routines', 'sessions', 'reschedule_log',
    'custom_exercises', 'exercise_videos', 'weight_logs', 'measurements', 'message_templates',
    'sent_messages'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- beta_coach_allowlist: sin políticas → nadie (salvo service role) la lee ni la escribe.

-- trainers: el coach se lee y edita a sí mismo; sus clientes leen su nombre y teléfonos.
grant select, update (name, title, sinpe_phone, whatsapp_phone) on public.trainers to authenticated;
create policy trainers_self_read on public.trainers for select to authenticated
  using (public.is_my_trainer_id(id) or public.is_client_of(id));
create policy trainers_self_update on public.trainers for update to authenticated
  using (public.is_my_trainer_id(id)) with check (public.is_my_trainer_id(id));

-- trainer_settings: el coach lee y edita; sus clientes leen (agenda, marca, límites).
grant select, update on public.trainer_settings to authenticated;
-- Cambiar trainer_id a otro coach lo impide el WITH CHECK (probado en 10_rls_test.sql).
create policy settings_read on public.trainer_settings for select to authenticated
  using (public.is_my_trainer_id(trainer_id) or public.is_client_of(trainer_id));
create policy settings_update on public.trainer_settings for update to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));

-- memberships y cobros: el coach SOLO lee los suyos. Escribe el servidor.
grant select on public.memberships, public.membership_charges to authenticated;
create policy membership_read on public.memberships for select to authenticated
  using (public.is_my_trainer_id(trainer_id));
create policy membership_charges_read on public.membership_charges for select to authenticated
  using (public.is_my_trainer_id(trainer_id));

-- clients: el coach CRUD de los suyos (sin poder tocar user_id: lo fija accept_invite);
-- el cliente lee su propia fila. El cliente edita sus preferencias solo por RPC.
grant select, delete on public.clients to authenticated;
grant insert (trainer_id, name, email, whatsapp, goal, deduct_on_no_show, payment_reminders) on public.clients to authenticated;
grant update (name, email, whatsapp, goal, deduct_on_no_show, payment_reminders, archived) on public.clients to authenticated;
create policy clients_coach_all on public.clients for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy clients_self_read on public.clients for select to authenticated
  using (user_id = (select auth.uid()) and not archived);

-- client_invites: el coach ve las suyas (sin el hash: no hay grant de esa columna).
grant select (id, trainer_id, client_id, expires_at, used_at) on public.client_invites to authenticated;
grant delete on public.client_invites to authenticated;
create policy invites_coach_read on public.client_invites for select to authenticated
  using (public.is_my_trainer_id(trainer_id));
create policy invites_coach_delete on public.client_invites for delete to authenticated
  using (public.is_my_trainer_id(trainer_id));

-- consents: cada usuario lee y registra los suyos; no se borran ni editan.
grant select, insert on public.consents to authenticated;
create policy consents_self_read on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy consents_self_insert on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Tablas "del coach, visibles para sus clientes" (configuración pública dentro del tenant).
grant select, insert, update, delete on public.package_offers, public.blocked_days to authenticated;
create policy offers_coach_all on public.package_offers for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy offers_client_read on public.package_offers for select to authenticated
  using (public.is_client_of(trainer_id));
create policy blocked_coach_all on public.blocked_days for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy blocked_client_read on public.blocked_days for select to authenticated
  using (public.is_client_of(trainer_id));

-- Tablas "por cliente": el coach CRUD; el cliente SOLO lee lo suyo.
grant select, insert, update, delete on
  public.client_packages, public.payments, public.recurring_slots, public.sessions,
  public.measurements, public.sent_messages, public.routines
  to authenticated;

create policy packages_coach_all on public.client_packages for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy packages_client_read on public.client_packages for select to authenticated
  using (public.is_my_client_id(client_id));

create policy payments_coach_all on public.payments for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy payments_client_read on public.payments for select to authenticated
  using (public.is_my_client_id(client_id));

create policy recurring_coach_all on public.recurring_slots for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy recurring_client_read on public.recurring_slots for select to authenticated
  using (public.is_my_client_id(client_id));

create policy sessions_coach_all on public.sessions for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy sessions_client_read on public.sessions for select to authenticated
  using (public.is_my_client_id(client_id));

create policy measurements_coach_all on public.measurements for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy measurements_client_read on public.measurements for select to authenticated
  using (public.is_my_client_id(client_id));

create policy messages_coach_all on public.sent_messages for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy messages_client_read on public.sent_messages for select to authenticated
  using (public.is_my_client_id(client_id));

-- routines: el coach CRUD (incluye sus planes con client_id null); el cliente lee las suyas.
create policy routines_coach_all on public.routines for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy routines_client_read on public.routines for select to authenticated
  using (client_id is not null and public.is_my_client_id(client_id));

-- recurring_skips y reschedule_log: el coach lee los de sus clientes; escribe el servidor (RPC).
grant select on public.recurring_skips, public.reschedule_log to authenticated;
create policy skips_coach_read on public.recurring_skips for select to authenticated
  using (exists (select 1 from public.recurring_slots r
                 where r.id = recurring_slot_id and public.is_my_trainer_id(r.trainer_id)));
create policy reschedule_log_read on public.reschedule_log for select to authenticated
  using (public.is_my_client_id(client_id)
         or exists (select 1 from public.clients c
                    where c.id = client_id and public.is_my_trainer_id(c.trainer_id)));

-- Ejercicios propios y videos: el coach CRUD; sus clientes leen (para ver su rutina).
grant select, insert, update, delete on public.custom_exercises, public.exercise_videos to authenticated;
create policy custom_ex_coach_all on public.custom_exercises for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy custom_ex_client_read on public.custom_exercises for select to authenticated
  using (public.is_client_of(trainer_id));
create policy videos_coach_all on public.exercise_videos for all to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy videos_client_read on public.exercise_videos for select to authenticated
  using (public.is_client_of(trainer_id));

-- weight_logs: única escritura directa del cliente (registrar y borrar los suyos).
-- El coach los lee (progreso). La FK compuesta impide inventar un trainer_id ajeno.
grant select, insert, delete on public.weight_logs to authenticated;
create policy weights_client_read on public.weight_logs for select to authenticated
  using (public.is_my_client_id(client_id));
create policy weights_client_insert on public.weight_logs for insert to authenticated
  with check (public.is_my_client_id(client_id) and day <= public.cr_today());
create policy weights_client_delete on public.weight_logs for delete to authenticated
  using (public.is_my_client_id(client_id));
create policy weights_coach_read on public.weight_logs for select to authenticated
  using (public.is_my_trainer_id(trainer_id));

-- message_templates: banco (trainer_id null) lo lee todo coach; las propias, CRUD del coach.
grant select, insert, update, delete on public.message_templates to authenticated;
create policy templates_read on public.message_templates for select to authenticated
  using ((trainer_id is null and exists (select 1 from public.trainers t where t.id = (select auth.uid())))
         or public.is_my_trainer_id(trainer_id));
create policy templates_coach_write on public.message_templates for insert to authenticated
  with check (public.is_my_trainer_id(trainer_id));
create policy templates_coach_update on public.message_templates for update to authenticated
  using (public.is_my_trainer_id(trainer_id)) with check (public.is_my_trainer_id(trainer_id));
create policy templates_coach_delete on public.message_templates for delete to authenticated
  using (public.is_my_trainer_id(trainer_id));

-- ---------------------------------------------------------------------------
-- Alta de coaches (solo allowlist) — trigger sobre auth.users
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.beta_coach_allowlist a where a.email = lower(new.email)) then
    insert into public.trainers (id, name)
      values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)));
    insert into public.trainer_settings (trainer_id) values (new.id);
    insert into public.memberships (trainer_id) values (new.id);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RPC de ejemplo (las demás se escriben en la fase de construcción; ver docs/beta/PLAN.md)
-- Todas: security definer, search_path vacío, validan auth.uid() y las reglas, y solo
-- quedan ejecutables por authenticated.
-- ---------------------------------------------------------------------------

/** Coach: crea una invitación para su cliente y devuelve el token en claro UNA sola vez. */
create or replace function public.create_client_invite(p_client_id uuid) returns text
  language plpgsql security definer set search_path = '' as $$
declare
  v_trainer uuid := (select auth.uid());
  v_token text;
begin
  if not exists (select 1 from public.clients c
                 where c.id = p_client_id and c.trainer_id = v_trainer and c.user_id is null) then
    raise exception 'No podés invitar a ese cliente.' using errcode = '42501';
  end if;
  -- Una invitación vigente por cliente: las anteriores sin usar se anulan.
  delete from public.client_invites where client_id = p_client_id and used_at is null;
  v_token := encode(extensions.gen_random_bytes(24), 'base64');
  v_token := translate(v_token, '+/=', '-_');
  insert into public.client_invites (trainer_id, client_id, token_sha256)
    values (v_trainer, p_client_id, extensions.digest(v_token, 'sha256'));
  return v_token;
end $$;

/** Cliente (ya con sesión iniciada por código al correo): acepta la invitación. */
create or replace function public.accept_client_invite(p_token text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_inv public.client_invites;
begin
  if v_user is null then
    raise exception 'Iniciá sesión para aceptar la invitación.' using errcode = '42501';
  end if;
  select * into v_inv from public.client_invites
    where token_sha256 = extensions.digest(coalesce(p_token, ''), 'sha256')
    for update;
  if v_inv.id is null or v_inv.used_at is not null or v_inv.expires_at < now() then
    raise exception 'La invitación no es válida o ya venció. Pedile a tu coach una nueva.' using errcode = '22023';
  end if;
  if exists (select 1 from public.trainers t where t.id = v_user) then
    raise exception 'Esta cuenta es de coach; usá otro correo para entrar como cliente.' using errcode = '22023';
  end if;
  if exists (select 1 from public.clients c where c.trainer_id = v_inv.trainer_id and c.user_id = v_user) then
    raise exception 'Ya sos cliente de este coach.' using errcode = '22023';
  end if;
  update public.clients set user_id = v_user where id = v_inv.client_id and user_id is null;
  if not found then
    raise exception 'La invitación ya fue usada.' using errcode = '22023';
  end if;
  update public.client_invites set used_at = now() where id = v_inv.id;
  return v_inv.client_id;
end $$;

/** Cliente: marca o desmarca "me gusta" en un mensaje propio (única columna que puede tocar). */
create or replace function public.toggle_message_like(p_message_id uuid) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare v_liked boolean;
begin
  update public.sent_messages m set liked = not m.liked
    where m.id = p_message_id and public.is_my_client_id(m.client_id)
    returning liked into v_liked;
  if v_liked is null then
    raise exception 'Mensaje no encontrado.' using errcode = '42501';
  end if;
  return v_liked;
end $$;

/** Cliente: edita sus preferencias (meta y recordatorios), sin poder tocar nada más. */
create or replace function public.update_my_preferences(p_client_id uuid, p_goal text, p_payment_reminders boolean)
  returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_my_client_id(p_client_id) then
    raise exception 'No autorizado.' using errcode = '42501';
  end if;
  update public.clients
    set goal = coalesce(p_goal, goal), payment_reminders = coalesce(p_payment_reminders, payment_reminders)
    where id = p_client_id;
end $$;

-- Ejecutables solo por usuarios con sesión.
do $$
declare f text;
begin
  foreach f in array array[
    'create_client_invite(uuid)', 'accept_client_invite(text)', 'toggle_message_like(uuid)',
    'update_my_preferences(uuid, text, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Las de identidad las usan las políticas; no hace falta exponerlas por la API.
  foreach f in array array['is_my_trainer_id(uuid)', 'is_my_client_id(uuid)', 'is_client_of(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  execute 'revoke all on function public.handle_new_user() from public, anon, authenticated';
end $$;

-- ---------------------------------------------------------------------------
-- Storage: buckets y políticas
--  receipts (privado): {trainer_id}/{client_id}/{archivo}. Sube el cliente en su carpeta;
--    lo leen el cliente dueño y su coach. No se sobrescribe ni lo borra el cliente.
--  logos (público de lectura): {trainer_id}/{archivo}. Solo el coach escribe en su carpeta.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipts', 'receipts', false, 307200, array['image/jpeg', 'image/png', 'image/webp']),
  ('logos', 'logos', true, 153600, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy receipts_client_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and public.is_my_client_id(((storage.foldername(objects.name))[2])::uuid)
    -- objects.name calificado: dentro del subquery, "name" sería clients.name.
    and exists (select 1 from public.clients c
                where c.id = ((storage.foldername(objects.name))[2])::uuid
                  and c.trainer_id::text = (storage.foldername(objects.name))[1])
  );
create policy receipts_read on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (public.is_my_trainer_id(((storage.foldername(name))[1])::uuid)
         or public.is_my_client_id(((storage.foldername(name))[2])::uuid))
  );
create policy receipts_coach_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.is_my_trainer_id(((storage.foldername(name))[1])::uuid));

create policy logos_coach_write on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_my_trainer_id(((storage.foldername(name))[1])::uuid));
create policy logos_coach_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_my_trainer_id(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'logos' and public.is_my_trainer_id(((storage.foldername(name))[1])::uuid));
create policy logos_coach_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_my_trainer_id(((storage.foldername(name))[1])::uuid));
