-- =====================================================================
--  Login de promotoras (aplicado en Supabase el 16/12/2026)
--  Las promotoras NO tienen acceso al panel: el panel depende de
--  admin_emails / panel_lectores. Ellas solo envían información.
--  Los usuarios se crean desde el panel (pestaña Usuarios → Edge Function
--  usuarios-admin). Ni correos ni contraseñas se guardan en este repositorio.
-- =====================================================================
create table if not exists public.promotoras_perfil (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  nombre text not null check (char_length(nombre) between 2 and 80),
  rol text not null default 'promotora' check (rol in ('promotora','ejecutivo')),
  campanas text[] not null default '{sodimac}',
  tiendas text[] not null default '{}',
  activo boolean not null default true,
  debe_cambiar_clave boolean not null default true,
  creado_at timestamptz not null default now(),
  clave_cambiada_at timestamptz
);
alter table public.promotoras_perfil enable row level security;
create policy "promotora ve su perfil" on public.promotoras_perfil for select to authenticated using (user_id = auth.uid());
create policy "admin ve perfiles" on public.promotoras_perfil for select to authenticated using (private.is_admin());
create policy "admin edita perfiles" on public.promotoras_perfil for update to authenticated using (private.is_admin()) with check (private.is_admin());

-- Perfil de quien inició sesión (null si no es promotora)
create or replace function public.mi_perfil()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('nombre', nombre, 'email', email, 'rol', rol, 'campanas', campanas,
    'tiendas', tiendas, 'activo', activo, 'debe_cambiar_clave', debe_cambiar_clave)
  from public.promotoras_perfil where user_id = auth.uid();
$$;

-- La promotora confirma que cambió su contraseña inicial
create or replace function public.clave_cambiada()
returns void language sql security definer set search_path = public as $$
  update public.promotoras_perfil set debe_cambiar_clave = false, clave_cambiada_at = now() where user_id = auth.uid();
$$;

-- Lista para la pestaña Usuarios (solo administradores)
create or replace function public.admin_usuarios()
returns table (user_id uuid, email text, nombre text, rol text, campanas text[], tiendas text[],
  activo boolean, debe_cambiar_clave boolean, creado_at timestamptz, clave_cambiada_at timestamptz, ultimo_ingreso timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not private.is_admin() then raise exception 'Solo administradores'; end if;
  return query select p.user_id, p.email, p.nombre, p.rol, p.campanas, p.tiendas, p.activo,
    p.debe_cambiar_clave, p.creado_at, p.clave_cambiada_at, u.last_sign_in_at
    from public.promotoras_perfil p join auth.users u on u.id = p.user_id order by p.nombre;
end $$;

revoke execute on function public.mi_perfil() from public, anon;
revoke execute on function public.clave_cambiada() from public, anon;
revoke execute on function public.admin_usuarios() from public, anon;
grant execute on function public.mi_perfil() to authenticated;
grant execute on function public.clave_cambiada() to authenticated;
grant execute on function public.admin_usuarios() to authenticated;

-- Cada registro queda firmado por el usuario; si es promotora, con su nombre real
alter table public.vouchers add column if not exists usuario_id uuid;
alter table public.ruleta_giros add column if not exists usuario_id uuid;
alter table public.precios_competencia add column if not exists usuario_id uuid;
alter table public.sos_analisis add column if not exists usuario_id uuid;

create or replace function private.firma_promotora()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is not null then
    new.usuario_id := auth.uid();
    select nombre, activo into p from public.promotoras_perfil where user_id = auth.uid();
    if found then
      if not p.activo then raise exception 'Tu acceso está desactivado. Habla con Marketing.'; end if;
      new.promotora := p.nombre;
    end if;
  else
    new.usuario_id := null;
  end if;
  return new;
end $$;

create trigger firma_promotora before insert on public.vouchers for each row execute function private.firma_promotora();
create trigger firma_promotora before insert on public.ruleta_giros for each row execute function private.firma_promotora();
create trigger firma_promotora before insert on public.precios_competencia for each row execute function private.firma_promotora();
create trigger firma_promotora before insert on public.sos_analisis for each row execute function private.firma_promotora();
