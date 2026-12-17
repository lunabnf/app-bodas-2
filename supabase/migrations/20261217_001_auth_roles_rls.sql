-- Fase 1.2: autenticación, roles y Row Level Security (RLS).
--
-- Roles:
--   * Backoffice (equipo interno): profiles.platform_role = 'backoffice'.
--   * Admin de boda (novios): fila en wedding_members con role 'owner' o 'admin'.
--   * Invitado: sin cuenta de Supabase por ahora (acceso por token, fase futura).
--
-- Reglas generales:
--   * Cualquiera (anon) puede LEER una boda publicada (status = 'active') y su
--     configuración y programa. Así funciona /w/:slug para los invitados.
--   * Solo los administradores de esa boda (o backoffice) pueden leer bodas en
--     borrador/pausadas y modificar sus datos.
--   * Nadie puede darse a sí mismo el rol de backoffice desde la app: ese rol
--     solo se asigna desde el panel SQL de Supabase.

-- ---------------------------------------------------------------------------
-- 1. Perfiles de usuario (uno por cada usuario de Supabase Auth)
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  platform_role text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_platform_role_check
    check (platform_role in ('user', 'backoffice'))
);

-- Crea el perfil automáticamente cuando alguien se registra.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', null)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Perfiles de usuarios que ya existieran antes de esta migración.
insert into public.profiles (id, email)
select u.id, u.email
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Miembros de cada boda (quién administra qué boda)
-- ---------------------------------------------------------------------------

create table if not exists public.wedding_members (
  wedding_id uuid not null references public.weddings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'admin',
  created_at timestamptz not null default now(),
  primary key (wedding_id, user_id),
  constraint wedding_members_role_check
    check (role in ('owner', 'admin'))
);

create index if not exists wedding_members_user_idx
  on public.wedding_members (user_id);

-- ---------------------------------------------------------------------------
-- 3. Funciones auxiliares para las políticas
--    (security definer para que no entren en bucle con el RLS de las tablas)
-- ---------------------------------------------------------------------------

create or replace function public.is_backoffice()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.platform_role = 'backoffice'
  );
$$;

create or replace function public.is_wedding_admin(target_wedding_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.wedding_members m
    where m.wedding_id = target_wedding_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_wedding_owner(target_wedding_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.wedding_members m
    where m.wedding_id = target_wedding_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;

create or replace function public.can_manage_wedding(target_wedding_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_backoffice() or public.is_wedding_admin(target_wedding_id);
$$;

create or replace function public.is_wedding_public(target_wedding_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.weddings w
    where w.id = target_wedding_id
      and w.status = 'active'
  );
$$;

-- Crear una boda y quedar como su propietario en un solo paso.
create or replace function public.create_wedding(
  p_slug text,
  p_event_name text,
  p_couple_label text default null,
  p_wedding_date date default null
)
returns public.weddings
language plpgsql
security definer
set search_path = ''
as $$
declare
  created public.weddings;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión para crear una boda'
      using errcode = '42501';
  end if;

  insert into public.weddings (slug, event_name, couple_label, wedding_date)
  values (lower(trim(p_slug)), p_event_name, p_couple_label, p_wedding_date)
  returning * into created;

  insert into public.wedding_settings (wedding_id) values (created.id);

  insert into public.wedding_members (wedding_id, user_id, role)
  values (created.id, auth.uid(), 'owner');

  return created;
end;
$$;

revoke all on function public.create_wedding(text, text, text, date) from public, anon;
grant execute on function public.create_wedding(text, text, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Activar RLS
-- ---------------------------------------------------------------------------

alter table public.weddings enable row level security;
alter table public.wedding_settings enable row level security;
alter table public.wedding_program_items enable row level security;
alter table public.profiles enable row level security;
alter table public.wedding_members enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Políticas: weddings
-- ---------------------------------------------------------------------------

drop policy if exists "weddings_select_public_or_admin" on public.weddings;
create policy "weddings_select_public_or_admin"
  on public.weddings for select
  to anon, authenticated
  using (status = 'active' or public.can_manage_wedding(id));

-- Altas directas solo desde backoffice; los novios usan create_wedding().
drop policy if exists "weddings_insert_backoffice" on public.weddings;
create policy "weddings_insert_backoffice"
  on public.weddings for insert
  to authenticated
  with check (public.is_backoffice());

drop policy if exists "weddings_update_admin" on public.weddings;
create policy "weddings_update_admin"
  on public.weddings for update
  to authenticated
  using (public.can_manage_wedding(id))
  with check (public.can_manage_wedding(id));

drop policy if exists "weddings_delete_owner" on public.weddings;
create policy "weddings_delete_owner"
  on public.weddings for delete
  to authenticated
  using (public.is_backoffice() or public.is_wedding_owner(id));

-- ---------------------------------------------------------------------------
-- 6. Políticas: wedding_settings
-- ---------------------------------------------------------------------------

drop policy if exists "wedding_settings_select" on public.wedding_settings;
create policy "wedding_settings_select"
  on public.wedding_settings for select
  to anon, authenticated
  using (public.is_wedding_public(wedding_id) or public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_settings_insert" on public.wedding_settings;
create policy "wedding_settings_insert"
  on public.wedding_settings for insert
  to authenticated
  with check (public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_settings_update" on public.wedding_settings;
create policy "wedding_settings_update"
  on public.wedding_settings for update
  to authenticated
  using (public.can_manage_wedding(wedding_id))
  with check (public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_settings_delete" on public.wedding_settings;
create policy "wedding_settings_delete"
  on public.wedding_settings for delete
  to authenticated
  using (public.can_manage_wedding(wedding_id));

-- ---------------------------------------------------------------------------
-- 7. Políticas: wedding_program_items
-- ---------------------------------------------------------------------------

drop policy if exists "wedding_program_items_select" on public.wedding_program_items;
create policy "wedding_program_items_select"
  on public.wedding_program_items for select
  to anon, authenticated
  using (public.is_wedding_public(wedding_id) or public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_program_items_insert" on public.wedding_program_items;
create policy "wedding_program_items_insert"
  on public.wedding_program_items for insert
  to authenticated
  with check (public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_program_items_update" on public.wedding_program_items;
create policy "wedding_program_items_update"
  on public.wedding_program_items for update
  to authenticated
  using (public.can_manage_wedding(wedding_id))
  with check (public.can_manage_wedding(wedding_id));

drop policy if exists "wedding_program_items_delete" on public.wedding_program_items;
create policy "wedding_program_items_delete"
  on public.wedding_program_items for delete
  to authenticated
  using (public.can_manage_wedding(wedding_id));

-- ---------------------------------------------------------------------------
-- 8. Políticas: profiles
-- ---------------------------------------------------------------------------

drop policy if exists "profiles_select_own_or_backoffice" on public.profiles;
create policy "profiles_select_own_or_backoffice"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_backoffice());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- El usuario solo puede cambiar su nombre, nunca su rol ni su email.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Políticas: wedding_members
-- ---------------------------------------------------------------------------

drop policy if exists "wedding_members_select" on public.wedding_members;
create policy "wedding_members_select"
  on public.wedding_members for select
  to authenticated
  using (user_id = auth.uid() or public.can_manage_wedding(wedding_id));

-- Solo el propietario de la boda (o backoffice) gestiona quién la administra.
drop policy if exists "wedding_members_insert" on public.wedding_members;
create policy "wedding_members_insert"
  on public.wedding_members for insert
  to authenticated
  with check (public.is_backoffice() or public.is_wedding_owner(wedding_id));

drop policy if exists "wedding_members_update" on public.wedding_members;
create policy "wedding_members_update"
  on public.wedding_members for update
  to authenticated
  using (public.is_backoffice() or public.is_wedding_owner(wedding_id))
  with check (public.is_backoffice() or public.is_wedding_owner(wedding_id));

drop policy if exists "wedding_members_delete" on public.wedding_members;
create policy "wedding_members_delete"
  on public.wedding_members for delete
  to authenticated
  using (public.is_backoffice() or public.is_wedding_owner(wedding_id));

revoke all on public.wedding_members from anon;
