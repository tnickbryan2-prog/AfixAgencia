-- =====================================================================
--  RUTA (beta): rutas semanales por promotora y check-in con foto
--  Acceso en beta: administradores arman y ven todo; una promotora solo
--  ve su ruta si su perfil tiene beta = true (nadie por ahora).
-- =====================================================================

alter table public.promotoras_perfil add column if not exists beta boolean not null default false;

-- mi_perfil ahora también informa si el usuario está en la beta
create or replace function public.mi_perfil()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nombre', nombre, 'email', email, 'rol', rol, 'campanas', campanas,
    'tiendas', tiendas, 'activo', activo, 'debe_cambiar_clave', debe_cambiar_clave, 'beta', beta)
  from public.promotoras_perfil where user_id = auth.uid();
$$;

-- Quién arma rutas (por ahora solo administradores)
create or replace function private.ruta_gestor()
returns boolean language sql stable security definer set search_path = public as $$
  select private.is_admin();
$$;

-- Promotora habilitada en la beta de Ruta
create or replace function private.ruta_promotora()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.promotoras_perfil where user_id = auth.uid() and activo and beta);
$$;

-- Visitas programadas: una por promotora y día
create table if not exists public.ruta_visitas (
  id uuid primary key default gen_random_uuid(),
  semana date not null,              -- lunes de la semana
  fecha date not null,
  user_id uuid not null references public.promotoras_perfil(user_id) on delete cascade,
  tienda text,                       -- null = descanso
  hora_inicio time,
  hora_fin time,
  nota text check (nota is null or char_length(nota) <= 300),
  actualizado_por text,
  updated_at timestamptz not null default now(),
  unique (user_id, fecha),
  check (tienda is null or (hora_inicio is not null and hora_fin is not null and hora_fin > hora_inicio))
);
create index if not exists ruta_visitas_semana on public.ruta_visitas (semana);

-- Semanas publicadas (la promotora solo ve semanas publicadas)
create table if not exists public.ruta_publicacion (
  semana date primary key,
  publicada_at timestamptz not null default now(),
  publicada_por text
);

-- Check-ins con foto (hora del servidor)
create table if not exists public.ruta_checkins (
  id bigint generated always as identity primary key,
  visita_id uuid not null references public.ruta_visitas(id) on delete cascade,
  user_id uuid not null,
  fecha_hora timestamptz not null default now(),
  tarde boolean not null default false,
  minutos_tarde int,
  foto_path text not null,
  lat double precision,
  lng double precision,
  precision_m double precision,
  validacion text check (validacion in ('ok', 'rechazada')),
  validado_por text,
  validado_at timestamptz
);
-- Un check-in vigente por visita (si se rechaza, puede repetirlo)
create unique index if not exists ruta_checkin_unico on public.ruta_checkins (visita_id)
  where validacion is distinct from 'rechazada';

alter table public.ruta_visitas enable row level security;
alter table public.ruta_publicacion enable row level security;
alter table public.ruta_checkins enable row level security;

create policy "ruta visitas gestor todo" on public.ruta_visitas for all to authenticated
  using (private.ruta_gestor()) with check (private.ruta_gestor());
create policy "ruta visitas promotora ve la suya" on public.ruta_visitas for select to authenticated
  using (user_id = auth.uid() and private.ruta_promotora()
         and exists (select 1 from public.ruta_publicacion p where p.semana = ruta_visitas.semana));

create policy "ruta publicacion gestor todo" on public.ruta_publicacion for all to authenticated
  using (private.ruta_gestor()) with check (private.ruta_gestor());
create policy "ruta publicacion promotora ve" on public.ruta_publicacion for select to authenticated
  using (private.ruta_promotora());

create policy "ruta checkins gestor ve" on public.ruta_checkins for select to authenticated using (private.ruta_gestor());
create policy "ruta checkins gestor valida" on public.ruta_checkins for update to authenticated
  using (private.ruta_gestor()) with check (private.ruta_gestor());
create policy "ruta checkins promotora ve los suyos" on public.ruta_checkins for select to authenticated
  using (user_id = auth.uid());
create policy "ruta checkins promotora registra" on public.ruta_checkins for insert to authenticated
  with check (private.ruta_promotora());

-- Sello de las visitas
create or replace function private.ruta_visita_firma()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.semana := new.fecha - ((extract(isodow from new.fecha)::int) - 1);
  new.updated_at := now();
  new.actualizado_por := coalesce(auth.jwt() ->> 'email', new.actualizado_por);
  return new;
end $$;
create or replace trigger ruta_visita_firma before insert or update on public.ruta_visitas
  for each row execute function private.ruta_visita_firma();

-- Reglas del check-in: su visita, de hoy (Lima), con tienda, desde 30 min antes del turno.
-- La hora la pone el servidor; "tarde" = más de 15 min después del inicio.
create or replace function private.ruta_checkin_reglas()
returns trigger language plpgsql security definer set search_path = public as $$
declare v record; ahora timestamp := (now() at time zone 'America/Lima');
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
  new.minutos_tarde := greatest(0, floor(extract(epoch from (ahora::time - v.hora_inicio)) / 60))::int;
  new.tarde := ahora::time > v.hora_inicio + interval '15 minutes';
  new.validacion := null; new.validado_por := null; new.validado_at := null;
  return new;
end $$;
create or replace trigger ruta_checkin_reglas before insert on public.ruta_checkins
  for each row execute function private.ruta_checkin_reglas();

create or replace function private.ruta_checkin_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- El gestor solo cambia la validación; el resto queda como lo registró la promotora
  new.visita_id := old.visita_id; new.user_id := old.user_id; new.fecha_hora := old.fecha_hora;
  new.tarde := old.tarde; new.minutos_tarde := old.minutos_tarde; new.foto_path := old.foto_path;
  new.lat := old.lat; new.lng := old.lng; new.precision_m := old.precision_m;
  new.validado_por := auth.jwt() ->> 'email'; new.validado_at := now();
  return new;
end $$;
create or replace trigger ruta_checkin_valida before update on public.ruta_checkins
  for each row execute function private.ruta_checkin_valida();

-- Fotos del check-in: bucket privado; cada promotora sube en su carpeta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ruta', 'ruta', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "ruta promotora sube foto" on storage.objects for insert to authenticated
  with check (bucket_id = 'ruta' and private.ruta_promotora() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ruta promotora ve su foto" on storage.objects for select to authenticated
  using (bucket_id = 'ruta' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ruta gestor ve fotos" on storage.objects for select to authenticated
  using (bucket_id = 'ruta' and private.ruta_gestor());

revoke execute on function private.ruta_gestor() from public, anon;
revoke execute on function private.ruta_promotora() from public, anon;
grant execute on function private.ruta_gestor() to authenticated;
grant execute on function private.ruta_promotora() to authenticated;
