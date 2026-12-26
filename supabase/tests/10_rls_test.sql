-- Pruebas de aislamiento (RLS) del esquema beta.
-- Correr con: supabase/tests/run_local.sh (PostgreSQL local + 00_local_shim.sql + migración).
-- Cada chequeo imprime "PASS: …"; el primero que falla corta la corrida con error.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- ---------- Ayudas ----------
create function public.t_ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', msg; end if;
  raise notice 'PASS: %', msg;
end $$;
create function public.t_err(stmt text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'PASS: % (error: %)', msg, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (se ejecutó sin error: %)', msg, stmt;
end $$;
/** Ejecuta stmt y devuelve cuántas filas tocó (UPDATE/DELETE que RLS filtra devuelven 0). */
create function public.t_rows(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt; get diagnostics n = row_count; return n;
end $$;
grant execute on function public.t_ok(boolean, text), public.t_err(text, text), public.t_rows(text) to authenticated, anon;

-- ---------- Datos (como superusuario) ----------
insert into public.beta_coach_allowlist (email) values ('andres@coach.test'), ('bea@coach.test');
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'andres@coach.test', '{"name":"Andrés Mora"}'),
  ('b0000000-0000-0000-0000-000000000002', 'bea@coach.test', '{"name":"Bea Soto"}'),
  ('c0000000-0000-0000-0000-000000000003', 'valeria@cliente.test', '{}'),
  ('d0000000-0000-0000-0000-000000000004', 'daniel@cliente.test', '{}'),
  ('e0000000-0000-0000-0000-000000000005', 'intruso@nadie.test', '{}');

select public.t_ok((select count(*) from public.trainers) = 2, 'solo los correos de la allowlist quedan como coach');
select public.t_ok(not exists (select 1 from public.trainers where id = 'e0000000-0000-0000-0000-000000000005'), 'un registro cualquiera no es coach');
select public.t_ok((select status from public.memberships where trainer_id = 'a0000000-0000-0000-0000-000000000001') = 'prueba'
                   and (select trial_ends_on from public.memberships where trainer_id = 'a0000000-0000-0000-0000-000000000001') = (public.cr_today() + interval '3 months')::date,
                   'el coach nuevo arranca con 3 meses de prueba');

insert into public.clients (id, trainer_id, user_id, name) values
  ('11111111-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 'Valeria Mora'),
  ('22222222-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000004', 'Daniel Quesada'),
  ('33333333-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', null, 'Lucía Campos');
insert into public.package_offers (trainer_id, sessions, per_week, weeks, price_crc) values
  ('a0000000-0000-0000-0000-000000000001', 8, 2, 4, 45000), ('b0000000-0000-0000-0000-000000000002', 12, 3, 4, 60000);
insert into public.client_packages (id, trainer_id, client_id, sessions, per_week, weeks, price_crc, starts_on, ends_on, state) values
  ('44444444-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 8, 2, 4, 45000, current_date, current_date + 28, 'pagado'),
  ('44444444-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', 12, 3, 4, 60000, current_date, current_date + 28, 'pagado');
insert into public.payments (trainer_id, client_id, kind, amount_crc, method, status, receipt_path) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'paquete', 45000, 'sinpe', 'pending_confirmation',
   'a0000000-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001/r1.jpg'),
  ('b0000000-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', 'paquete', 60000, 'card', 'paid', null);
insert into public.sessions (trainer_id, client_id, starts_at, ends_at, title) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '1 day', now() + interval '1 day 1 hour', 'Tren superior A'),
  ('b0000000-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', now() + interval '1 day', now() + interval '1 day 1 hour', 'Pecho');
insert into public.measurements (trainer_id, client_id, day, peso, grasa, musculo) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', current_date - 1, 72.4, 27.2, 29.4);
insert into public.sent_messages (id, trainer_id, client_id, body) values
  ('55555555-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', '¡5 seguidas, Valeria!');
insert into public.message_templates (trainer_id, kind, body) values
  (null, 'felicitacion', '¡Qué buena semana, {nombre}!'),
  ('b0000000-0000-0000-0000-000000000002', 'recordatorio', 'Plantilla privada de Bea');
insert into storage.objects (bucket_id, name, owner) values
  ('receipts', 'a0000000-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001/r1.jpg', 'c0000000-0000-0000-0000-000000000003'),
  ('receipts', 'b0000000-0000-0000-0000-000000000002/22222222-0000-0000-0000-000000000002/r2.jpg', 'd0000000-0000-0000-0000-000000000004');

-- ---------- anon: nada ----------
set role anon;
select public.t_err('select * from public.clients', 'anon no puede leer clientes');
select public.t_err('select * from public.trainers', 'anon no puede leer coaches');
select public.t_err('select public.accept_client_invite(''x'')', 'anon no puede aceptar invitaciones');
reset role;

-- ---------- Coach Andrés ----------
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
select public.t_ok((select count(*) from public.clients) = 2, 'Andrés ve solo sus 2 clientes');
select public.t_ok(not exists (select 1 from public.clients where trainer_id = 'b0000000-0000-0000-0000-000000000002'), 'Andrés no ve clientes de Bea');
select public.t_ok((select count(*) from public.payments) = 1, 'Andrés ve solo sus pagos');
select public.t_ok((select count(*) from public.sessions) = 1, 'Andrés ve solo sus sesiones');
select public.t_ok((select count(*) from public.package_offers) = 1, 'Andrés ve solo sus ofertas');
select public.t_ok((select count(*) from public.message_templates) = 1, 'Andrés ve el banco pero no las plantillas de Bea');
select public.t_ok((select count(*) from public.trainers) = 1, 'Andrés no ve a otros coaches');
select public.t_err($$insert into public.clients (trainer_id, name) values ('b0000000-0000-0000-0000-000000000002', 'Colado')$$,
                    'Andrés no puede crear un cliente a nombre de Bea');
select public.t_err($$insert into public.sessions (trainer_id, client_id, starts_at, ends_at)
                      values ('a0000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', now() + interval '3 days', now() + interval '3 days 1 hour')$$,
                    'Andrés no puede agendar a un cliente de Bea (FK compuesta)');
select public.t_err($$update public.clients set trainer_id = 'b0000000-0000-0000-0000-000000000002' where id = '11111111-0000-0000-0000-000000000001'$$,
                    'Andrés no puede pasar un cliente a otro coach');
select public.t_err($$update public.clients set user_id = 'e0000000-0000-0000-0000-000000000005' where id = '33333333-0000-0000-0000-000000000003'$$,
                    'Andrés no puede asignar a mano el usuario de un cliente (solo por invitación)');
select public.t_ok(public.t_rows($$update public.payments set status = 'paid' where trainer_id = 'b0000000-0000-0000-0000-000000000002'$$) = 0,
                   'Andrés no puede tocar pagos de Bea');
select public.t_err($$update public.memberships set status = 'activa' where trainer_id = 'a0000000-0000-0000-0000-000000000001'$$,
                    'Andrés no puede activarse la membresía a sí mismo');
select public.t_err($$insert into public.membership_charges (trainer_id, charged_on, amount_usd, status) values ('a0000000-0000-0000-0000-000000000001', current_date, 19.99, 'pagado')$$,
                    'Andrés no puede inventarse un cobro de membresía');
select public.t_err($$update public.trainer_settings set trainer_id = 'b0000000-0000-0000-0000-000000000002'$$,
                    'Andrés no puede pasar sus ajustes a otro coach');
select public.t_err($$update public.trainers set id = 'e0000000-0000-0000-0000-000000000005'$$, 'Andrés no puede cambiar su id de coach');
select public.t_err('select * from public.beta_coach_allowlist', 'un coach no puede leer la allowlist');
select public.t_err($$insert into public.beta_coach_allowlist values ('amigo@x.test')$$, 'un coach no puede agregar coaches a la allowlist');
select public.t_err('select token_sha256 from public.client_invites', 'el coach no puede leer el hash de las invitaciones');
select public.t_err($$insert into public.sessions (trainer_id, client_id, starts_at, ends_at)
                      values ('a0000000-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000003',
                              (select starts_at + interval '30 minutes' from public.sessions limit 1),
                              (select starts_at + interval '90 minutes' from public.sessions limit 1))$$,
                    'no se pueden cruzar dos sesiones del mismo coach');
select public.t_ok((select count(*) from storage.objects where bucket_id = 'receipts') = 1, 'Andrés ve solo los comprobantes de sus clientes');
-- Invitación para Lucía
create temp table inv as select public.create_client_invite('33333333-0000-0000-0000-000000000003') as token;
select public.t_ok((select length(token) from inv) >= 30, 'el coach obtiene un token de invitación largo');
select public.t_err($$select public.create_client_invite('22222222-0000-0000-0000-000000000002')$$, 'no se puede invitar a un cliente ajeno');
select public.t_err($$select public.create_client_invite('11111111-0000-0000-0000-000000000001')$$, 'no se puede invitar a un cliente que ya tiene cuenta');
reset role;
select public.t_ok((select count(*) from public.client_invites where used_at is null) = 1, 'queda una invitación guardada');
select public.t_ok(not exists (select 1 from public.client_invites i, inv where i.token_sha256 = convert_to(inv.token, 'UTF8')),
                   'el token no se guarda en claro');

-- ---------- Cliente Valeria ----------
set role authenticated;
set request.jwt.claim.sub = 'c0000000-0000-0000-0000-000000000003';
select public.t_ok((select count(*) from public.clients) = 1, 'Valeria ve solo su ficha');
select public.t_ok((select count(*) from public.sessions) = 1, 'Valeria ve solo sus sesiones');
select public.t_ok((select count(*) from public.payments) = 1, 'Valeria ve solo sus pagos');
select public.t_ok((select count(*) from public.package_offers) = 1, 'Valeria ve las ofertas de su coach y no las de Bea');
select public.t_ok((select count(*) from public.trainers) = 1 and (select name from public.trainers) = 'Andrés Mora', 'Valeria ve a su coach');
select public.t_ok((select count(*) from public.measurements) = 1, 'Valeria ve sus medidas');
select public.t_ok((select count(*) from public.message_templates) = 0, 'Valeria no ve plantillas de mensajes');
select public.t_ok((select count(*) from public.memberships) = 0, 'Valeria no ve la membresía de su coach');
select public.t_ok(public.t_rows($$update public.client_packages set state = 'pagado', sessions = 99$$) = 0, 'Valeria no puede editar su paquete');
reset role;
select public.t_ok((select sessions from public.client_packages where id = '44444444-0000-0000-0000-000000000001') = 8, '…y el paquete quedó igual');
select public.t_ok((select deduct_on_no_show from public.clients where id = '11111111-0000-0000-0000-000000000001') is null
                   and (select client_reschedules_per_month from public.trainer_settings where trainer_id = 'a0000000-0000-0000-0000-000000000001') = 2,
                   '…ni su ficha ni los ajustes del coach cambiaron');
set role authenticated;
set request.jwt.claim.sub = 'c0000000-0000-0000-0000-000000000003';
select public.t_err($$insert into public.payments (trainer_id, client_id, kind, amount_crc, method, status)
                      values ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'paquete', 1, 'sinpe', 'paid')$$,
                    'Valeria no puede crear un pago "pagado"');
select public.t_err($$insert into public.sessions (trainer_id, client_id, starts_at, ends_at)
                      values ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', now() + interval '5 days', now() + interval '5 days 1 hour')$$,
                    'Valeria no puede agendarse directo en la tabla (solo por RPC con reglas)');
select public.t_ok(public.t_rows($$update public.sessions set attendance = 'asistio'$$) = 0, 'Valeria no puede marcarse asistencia');
select public.t_ok(public.t_rows($$update public.clients set deduct_on_no_show = false, name = 'X'$$) = 0, 'Valeria no puede editar su ficha directo (faltas, nombre)');
select public.t_ok(public.t_rows($$update public.trainer_settings set client_reschedules_per_month = 10$$) = 0, 'Valeria no puede cambiar el cupo de reagendados');
select public.t_err($$insert into public.measurements (trainer_id, client_id, day, peso, grasa, musculo)
                      values ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', current_date, 60, 20, 30)$$,
                    'Valeria no puede escribir sus medidas (las registra el coach)');
insert into public.weight_logs (trainer_id, client_id, exercise_id, kg, reps, sets)
  values ('a0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Barbell_Bench_Press_-_Medium_Grip', 30, 8, 3);
select public.t_ok((select count(*) from public.weight_logs) = 1, 'Valeria registra un peso propio');
select public.t_err($$insert into public.weight_logs (trainer_id, client_id, exercise_id, kg)
                      values ('b0000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 'x', 30)$$,
                    'Valeria no puede colgar su peso en otro coach');
select public.t_err($$insert into public.weight_logs (trainer_id, client_id, exercise_id, kg)
                      values ('b0000000-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', 'x', 30)$$,
                    'Valeria no puede registrar pesos de otro cliente');
select public.t_ok(public.toggle_message_like('55555555-0000-0000-0000-000000000001') = true, 'Valeria da "me gusta" a su mensaje por RPC');
select public.t_ok(public.t_rows($$update public.sent_messages set body = 'editado'$$) = 0, 'Valeria no puede editar el texto de un mensaje');
select public.update_my_preferences('11111111-0000-0000-0000-000000000001', 'ganar_musculo', null);
select public.t_ok((select goal from public.clients) = 'ganar_musculo', 'Valeria cambia su meta por RPC');
select public.t_err($$select public.update_my_preferences('22222222-0000-0000-0000-000000000002', 'salud', null)$$, 'Valeria no puede cambiar preferencias de otro cliente');
select public.t_ok((select count(*) from storage.objects where bucket_id = 'receipts') = 1, 'Valeria ve solo su comprobante');
insert into storage.objects (bucket_id, name) values
  ('receipts', 'a0000000-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001/r3.jpg');
select public.t_ok(true, 'Valeria sube un comprobante en su carpeta');
select public.t_err($$insert into storage.objects (bucket_id, name) values
  ('receipts', 'b0000000-0000-0000-0000-000000000002/22222222-0000-0000-0000-000000000002/x.jpg')$$, 'Valeria no puede subir en la carpeta de otro cliente');
select public.t_err($$insert into storage.objects (bucket_id, name) values
  ('receipts', 'b0000000-0000-0000-0000-000000000002/11111111-0000-0000-0000-000000000001/x.jpg')$$, 'Valeria no puede subir con su id bajo otro coach');
select public.t_ok(public.t_rows($$delete from storage.objects where bucket_id = 'receipts'$$) = 0, 'Valeria no puede borrar comprobantes');
select public.t_err($$insert into storage.objects (bucket_id, name) values ('logos', 'a0000000-0000-0000-0000-000000000001/logo.png')$$,
                    'un cliente no puede subir el logo del coach');
select public.t_err($$select public.create_client_invite('33333333-0000-0000-0000-000000000003')$$, 'un cliente no puede crear invitaciones');
reset role;

-- ---------- Invitación: el intruso no puede usar un token falso; Lucía con el bueno ----------
set role authenticated;
set request.jwt.claim.sub = 'e0000000-0000-0000-0000-000000000005';
select public.t_ok((select count(*) from public.clients) = 0, 'un usuario sin invitación no ve nada');
select public.t_err($$select public.accept_client_invite('token-falso')$$, 'un token falso no sirve');
select public.t_ok(public.accept_client_invite((select token from inv)) = '33333333-0000-0000-0000-000000000003', 'con el token correcto queda como cliente de Andrés');
select public.t_ok((select count(*) from public.clients) = 1 and (select count(*) from public.package_offers) = 1, 'ahora ve su ficha y las ofertas de su coach');
select public.t_ok((select count(*) from public.sessions) = 0, 'pero no ve las sesiones de Valeria');
reset role;
set role authenticated;
set request.jwt.claim.sub = 'd0000000-0000-0000-0000-000000000004';
select public.t_err($$select public.accept_client_invite((select token from inv))$$, 'una invitación usada no se puede reusar');
reset role;
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
select public.t_err($$select public.accept_client_invite('cualquiera')$$, 'una cuenta de coach no acepta invitaciones de cliente');

-- ---------- Cliente archivado pierde el acceso ----------
update public.clients set archived = true where id = '11111111-0000-0000-0000-000000000001';
reset role;
set role authenticated;
set request.jwt.claim.sub = 'c0000000-0000-0000-0000-000000000003';
select public.t_ok((select count(*) from public.sessions) = 0 and (select count(*) from public.clients) = 0,
                   'un cliente archivado por su coach ya no ve nada');
reset role;

-- ---------- Coach Bea: tampoco ve lo de Andrés ----------
set role authenticated;
set request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000002';
select public.t_ok((select count(*) from public.clients) = 1, 'Bea ve solo su cliente');
select public.t_ok((select count(*) from public.weight_logs) = 0, 'Bea no ve pesos de clientes de Andrés');
select public.t_ok((select count(*) from storage.objects where bucket_id = 'receipts') = 1, 'Bea ve solo el comprobante de su cliente');
select public.t_ok(public.t_rows($$delete from public.sessions where trainer_id = 'a0000000-0000-0000-0000-000000000001'$$) = 0, 'Bea no puede borrar sesiones de Andrés');
reset role;

select 'FIN: todas las pruebas de RLS pasaron' as resultado;
