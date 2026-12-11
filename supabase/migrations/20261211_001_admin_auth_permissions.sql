begin;

-- Do not silently combine these policies with unknown permissive policies from
-- a manually configured deployment. Review that deployment before migrating.
do $$
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('weddings', 'wedding_settings', 'wedding_program_items')
  ) then
    raise exception 'Existing wedding policies found: review and reconcile them before applying this migration';
  end if;
end;
$$;

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated, service_role;

create table app_private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table app_private.wedding_admins (
  user_id uuid not null references auth.users(id) on delete cascade,
  wedding_id uuid not null references public.weddings(id) on delete cascade,
  primary key (user_id, wedding_id)
);
alter table app_private.platform_admins enable row level security;
alter table app_private.wedding_admins enable row level security;
revoke all on app_private.platform_admins, app_private.wedding_admins from public, anon, authenticated;
grant all on app_private.platform_admins, app_private.wedding_admins to service_role;
-- No client write policies. Memberships are provisioned only by trusted SQL/backend.

create function app_private.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from app_private.platform_admins where user_id = (select auth.uid()));
$$;

create function app_private.can_manage_wedding(target_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select app_private.is_platform_admin() or exists (
    select 1 from app_private.wedding_admins
    where user_id = (select auth.uid()) and wedding_id = target_id
  );
$$;
revoke all on function app_private.is_platform_admin() from public, anon;
revoke all on function app_private.can_manage_wedding(uuid) from public, anon;
grant execute on function app_private.is_platform_admin(), app_private.can_manage_wedding(uuid) to authenticated;

create function public.get_admin_access(p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  platform_admin boolean;
  target public.weddings%rowtype;
begin
  if caller is null then return null; end if;
  platform_admin := app_private.is_platform_admin();
  if p_slug is null then
    if not platform_admin then return null; end if;
    return jsonb_build_object('userId', caller, 'role', 'super_admin', 'event', null);
  end if;

  select * into target from public.weddings where slug = lower(trim(p_slug));
  if not found or not app_private.can_manage_wedding(target.id) then return null; end if;
  return jsonb_build_object(
    'userId', caller,
    'role', case when platform_admin then 'super_admin' else 'event_admin' end,
    'event', jsonb_build_object('eventId', target.id, 'slug', target.slug,
      'coupleLabel', coalesce(target.couple_label, target.event_name))
  );
end;
$$;
revoke all on function public.get_admin_access(text) from public, anon;
grant execute on function public.get_admin_access(text) to authenticated;

alter table public.weddings enable row level security;
alter table public.wedding_settings enable row level security;
alter table public.wedding_program_items enable row level security;
revoke all on public.weddings, public.wedding_settings, public.wedding_program_items from public, anon, authenticated;
grant select on public.weddings, public.wedding_settings, public.wedding_program_items to anon, authenticated;
grant insert, update, delete on public.weddings, public.wedding_settings, public.wedding_program_items to authenticated;

create policy weddings_public_read on public.weddings for select to anon, authenticated
  using (status = 'active');
create policy weddings_admin on public.weddings for all to authenticated
  using (app_private.can_manage_wedding(id)) with check (app_private.can_manage_wedding(id));

create policy settings_public_read on public.wedding_settings for select to anon, authenticated
  using (guest_home_enabled and exists (
    select 1 from public.weddings w where w.id = wedding_id and w.status = 'active'
  ));
create policy settings_admin on public.wedding_settings for all to authenticated
  using (app_private.can_manage_wedding(wedding_id)) with check (app_private.can_manage_wedding(wedding_id));

create policy program_public_read on public.wedding_program_items for select to anon, authenticated
  using (exists (
    select 1 from public.weddings w
    join public.wedding_settings s on s.wedding_id = w.id
    where w.id = wedding_program_items.wedding_id and w.status = 'active'
      and s.guest_home_enabled and s.mostrar_programa
  ));
create policy program_admin on public.wedding_program_items for all to authenticated
  using (app_private.can_manage_wedding(wedding_id)) with check (app_private.can_manage_wedding(wedding_id));

commit;
