-- =====================================================================
--  RUTA (beta) · puntualidad con tolerancia, control de fotos e historial
--  - Puntual hasta inicio + 15 min (ej. 8:30 → hasta 8:45); desde 8:46 es tardanza
--  - Foto: fecha de la cámara del mismo día, foto repetida (huella exacta)
--    y posible réplica (huella visual parecida a otra ya usada)
--  - Bitácora: cada cambio de ruta, publicación, check-in y validación
-- =====================================================================

alter table public.ruta_checkins add column if not exists foto_sha256 text;
alter table public.ruta_checkins add column if not exists foto_phash bigint;
alter table public.ruta_checkins add column if not exists foto_fecha timestamptz;      -- fecha de la cámara (EXIF) o del archivo
alter table public.ruta_checkins add column if not exists foto_fuente text;            -- exif | archivo | ninguna
alter table public.ruta_checkins add column if not exists alertas text[] not null default '{}';
alter table public.ruta_checkins add column if not exists replica_de bigint;
alter table public.ruta_checkins add column if not exists motivo text;
create index if not exists ruta_checkins_sha on public.ruta_checkins (foto_sha256);

create or replace function private.ruta_checkin_reglas()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v record; r record;
  ahora timestamp := (now() at time zone 'America/Lima');
  minuto time := date_trunc('minute', (now() at time zone 'America/Lima'))::time;
  rechazo text; al text[] := '{}';
begin
  select * into v from public.ruta_visitas where id = new.visita_id;
  if not found or v.user_id <> auth.uid() then raise exception 'Esta visita no es tuya.'; end if;
  if v.tienda is null then raise exception 'Ese día es de descanso.'; end if;
  if v.fecha <> ahora::date then raise exception 'Solo puedes hacer check-in el mismo día de la visita.'; end if;
  if ahora::time < v.hora_inicio - interval '30 minutes' then
    raise exception 'El check-in se abre 30 minutos antes de tu turno (%).', to_char(v.hora_inicio, 'HH24:MI');
  end if;
  if new.foto_path is null or new.foto_path not like auth.uid()::text || '/%' then raise exception 'Falta la foto.'; end if;

  new.user_id := auth.uid();
  new.fecha_hora := now();
  -- Tolerancia de 15 minutos: hasta inicio + 15 es puntual; los minutos de tardanza se cuentan desde el inicio
  new.tarde := minuto > v.hora_inicio + interval '15 minutes';
  new.minutos_tarde := case when new.tarde then floor(extract(epoch from (minuto - v.hora_inicio)) / 60)::int else 0 end;

  -- Fecha de la foto: debe ser de hoy
  if new.foto_fecha is null then
    al := al || 'sin_fecha_foto';
  elsif (new.foto_fecha at time zone 'America/Lima')::date <> ahora::date then
    al := al || 'foto_otro_dia';
    rechazo := 'La foto no es de hoy (es del ' || to_char(new.foto_fecha at time zone 'America/Lima', 'DD/MM/YYYY') || '). Toma una foto nueva con la cámara.';
  elsif new.foto_fecha < now() - interval '60 minutes' then
    al := al || 'foto_de_hace_horas';
  end if;

  -- Foto repetida: mismo archivo ya usado en otro check-in
  if new.foto_sha256 is not null then
    select id into r from public.ruta_checkins where foto_sha256 = new.foto_sha256 order by id limit 1;
    if found then
      al := al || 'foto_repetida'; new.replica_de := r.id;
      rechazo := coalesce(rechazo, 'Esta foto ya se usó en otro check-in. Toma una foto nueva con la cámara.');
    end if;
  end if;

  -- Posible réplica: imagen casi idéntica a una ya usada (la revisa Marketing)
  if new.foto_phash is not null and new.replica_de is null then
    select id into r from public.ruta_checkins
      where foto_phash is not null and bit_count(int8send(foto_phash # new.foto_phash)) <= 5
      order by id desc limit 1;
    if found then al := al || 'posible_replica'; new.replica_de := r.id; end if;
  end if;

  new.alertas := al;
  if rechazo is not null then
    new.validacion := 'rechazada'; new.motivo := rechazo; new.validado_por := 'sistema'; new.validado_at := now();
  else
    new.validacion := null; new.motivo := null; new.validado_por := null; new.validado_at := null;
  end if;
  return new;
end $$;

create or replace function private.ruta_checkin_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- El gestor solo cambia la validación y su motivo; lo demás queda como se registró
  new.visita_id := old.visita_id; new.user_id := old.user_id; new.fecha_hora := old.fecha_hora;
  new.tarde := old.tarde; new.minutos_tarde := old.minutos_tarde; new.foto_path := old.foto_path;
  new.lat := old.lat; new.lng := old.lng; new.precision_m := old.precision_m;
  new.foto_sha256 := old.foto_sha256; new.foto_phash := old.foto_phash; new.foto_fecha := old.foto_fecha;
  new.foto_fuente := old.foto_fuente; new.alertas := old.alertas; new.replica_de := old.replica_de;
  new.validado_por := auth.jwt() ->> 'email'; new.validado_at := now();
  return new;
end $$;

-- Bitácora (solo se agrega; nadie la edita ni la borra)
create table if not exists public.ruta_historial (
  id bigint generated always as identity primary key,
  fecha timestamptz not null default now(),
  tipo text not null,
  user_id uuid,
  visita_id uuid,
  checkin_id bigint,
  detalle jsonb not null default '{}',
  actor text
);
create index if not exists ruta_historial_fecha on public.ruta_historial (fecha desc);
alter table public.ruta_historial enable row level security;
create policy "ruta historial gestor ve" on public.ruta_historial for select to authenticated using (private.ruta_gestor());

create or replace function private.ruta_log_visita()
returns trigger language plpgsql security definer set search_path = public as $$
declare actor text := coalesce(auth.jwt() ->> 'email', 'sistema');
begin
  if tg_op = 'INSERT' then
    insert into public.ruta_historial (tipo, user_id, visita_id, detalle, actor)
    values ('ruta_asignada', new.user_id, new.id, jsonb_build_object('fecha', new.fecha, 'tienda', new.tienda, 'inicio', new.hora_inicio, 'fin', new.hora_fin, 'nota', new.nota), actor);
    return new;
  elsif tg_op = 'UPDATE' then
    if (old.tienda, old.hora_inicio, old.hora_fin, old.nota) is distinct from (new.tienda, new.hora_inicio, new.hora_fin, new.nota) then
      insert into public.ruta_historial (tipo, user_id, visita_id, detalle, actor)
      values ('ruta_cambiada', new.user_id, new.id, jsonb_build_object('fecha', new.fecha,
        'antes', jsonb_build_object('tienda', old.tienda, 'inicio', old.hora_inicio, 'fin', old.hora_fin, 'nota', old.nota),
        'ahora', jsonb_build_object('tienda', new.tienda, 'inicio', new.hora_inicio, 'fin', new.hora_fin, 'nota', new.nota)), actor);
    end if;
    return new;
  else
    insert into public.ruta_historial (tipo, user_id, visita_id, detalle, actor)
    values ('ruta_quitada', old.user_id, old.id, jsonb_build_object('fecha', old.fecha, 'tienda', old.tienda, 'inicio', old.hora_inicio, 'fin', old.hora_fin), actor);
    return old;
  end if;
end $$;
create or replace trigger ruta_log_visita after insert or update or delete on public.ruta_visitas
  for each row execute function private.ruta_log_visita();

create or replace function private.ruta_log_publicacion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.ruta_historial (tipo, detalle, actor)
  values ('ruta_publicada', jsonb_build_object('semana', new.semana), coalesce(auth.jwt() ->> 'email', new.publicada_por, 'sistema'));
  return new;
end $$;
create or replace trigger ruta_log_publicacion after insert or update on public.ruta_publicacion
  for each row execute function private.ruta_log_publicacion();

create or replace function private.ruta_log_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select fecha, tienda, hora_inicio into v from public.ruta_visitas where id = new.visita_id;
  if tg_op = 'INSERT' then
    insert into public.ruta_historial (tipo, user_id, visita_id, checkin_id, detalle, actor)
    values (case when new.validacion = 'rechazada' then 'checkin_rechazado' else 'checkin' end, new.user_id, new.visita_id, new.id,
      jsonb_build_object('fecha', v.fecha, 'tienda', v.tienda, 'inicio', v.hora_inicio,
        'hora', to_char(new.fecha_hora at time zone 'America/Lima', 'HH24:MI'), 'tarde', new.tarde, 'minutos_tarde', new.minutos_tarde,
        'alertas', new.alertas, 'motivo', new.motivo),
      coalesce(auth.jwt() ->> 'email', 'sistema'));
  elsif new.validacion is distinct from old.validacion or new.motivo is distinct from old.motivo then
    insert into public.ruta_historial (tipo, user_id, visita_id, checkin_id, detalle, actor)
    values ('foto_' || coalesce(new.validacion, 'sin_validar'), new.user_id, new.visita_id, new.id,
      jsonb_build_object('fecha', v.fecha, 'tienda', v.tienda, 'motivo', new.motivo), coalesce(auth.jwt() ->> 'email', 'sistema'));
  end if;
  return new;
end $$;
create or replace trigger ruta_log_checkin after insert or update on public.ruta_checkins
  for each row execute function private.ruta_log_checkin();
