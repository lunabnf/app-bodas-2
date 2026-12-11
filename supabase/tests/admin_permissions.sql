-- Run only against an isolated test database after applying migrations.
-- All fixtures are rolled back; never run security tests against production.
begin;
insert into auth.users(id, email) values
 ('11111111-1111-4111-8111-111111111111', 'admin-a@example.test'),
 ('22222222-2222-4222-8222-222222222222', 'outsider@example.test'),
 ('33333333-3333-4333-8333-333333333333', 'platform@example.test');
insert into public.weddings(id, slug, event_name, status) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'security-test-a', 'A', 'draft'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'security-test-b', 'B', 'draft'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'security-test-public', 'Public', 'active');
insert into public.wedding_settings(wedding_id, guest_home_enabled, mostrar_programa)
 select id, true, true from public.weddings where slug like 'security-test-%';
insert into public.wedding_program_items(wedding_id, title)
 select id, 'Program' from public.weddings where slug like 'security-test-%';
insert into app_private.wedding_admins values
 ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into app_private.platform_admins values ('33333333-3333-4333-8333-333333333333');

set local role anon;
do $$
begin
  if (select count(*) from public.weddings where slug like 'security-test-%') <> 1 then
    raise exception 'Anonymous reader can see private weddings'; end if;
  if (select count(*) from public.wedding_program_items where title = 'Program') <> 1 then
    raise exception 'Anonymous program visibility is incorrect'; end if;
  begin
    perform public.get_admin_access('security-test-a');
    raise exception 'Anonymous RPC unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.weddings(slug, event_name) values ('unauthorized', 'Bad');
    raise exception 'Anonymous insert unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
do $$
begin
  if public.get_admin_access('security-test-a')->>'role' is distinct from 'event_admin' then
    raise exception 'Assigned admin denied'; end if;
  if public.get_admin_access('security-test-b') is not null or public.get_admin_access(null) is not null then
    raise exception 'Admin can enter another wedding/backoffice'; end if;
  if (select count(*) from public.weddings where slug like 'security-test-%') <> 2 then
    raise exception 'Admin read isolation incorrect'; end if;
  update public.wedding_settings set novio = 'Authorized' where wedding_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if not found then raise exception 'Authorized update denied'; end if;
  update public.wedding_settings set novio = 'Unauthorized' where wedding_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  if found then raise exception 'Cross-wedding update allowed'; end if;
  delete from public.weddings where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  if found then raise exception 'Cross-wedding delete allowed'; end if;
  begin
    insert into public.wedding_program_items(wedding_id, title) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Unauthorized');
    raise exception 'Cross-wedding insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.wedding_settings set wedding_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
      where wedding_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'Changing wedding ownership allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into app_private.platform_admins values ('11111111-1111-4111-8111-111111111111');
    raise exception 'Self-promotion allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into app_private.wedding_admins values ('11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    raise exception 'Self-assignment allowed';
  exception when insufficient_privilege then null; end;
  begin
    truncate public.weddings cascade;
    raise exception 'Client truncate allowed';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
set local role authenticated;
do $$
begin
  if public.get_admin_access('security-test-a') is not null or public.get_admin_access(null) is not null then
    raise exception 'Non-member has admin access'; end if;
  update public.wedding_settings set novio = 'Outsider' where wedding_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  if found then raise exception 'Public visibility grants write access'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
set local role authenticated;
do $$
begin
  if public.get_admin_access(null)->>'role' is distinct from 'super_admin' then raise exception 'Platform admin denied'; end if;
  if public.get_admin_access('security-test-b')->'event'->>'slug' is distinct from 'security-test-b' then
    raise exception 'Platform wedding access denied'; end if;
  update public.wedding_settings set novio = 'Platform' where wedding_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  if not found then raise exception 'Platform update denied'; end if;
  insert into public.weddings(slug, event_name) values ('security-test-created', 'Created');
end;
$$;
reset role;

-- Revocation takes effect on the next database request, without JWT expiry.
delete from app_private.wedding_admins where user_id = '11111111-1111-4111-8111-111111111111';
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
do $$
begin
  if public.get_admin_access('security-test-a') is not null then raise exception 'Revoked admin still authorized'; end if;
  update public.wedding_settings set novio = 'Revoked' where wedding_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  if found then raise exception 'Revoked admin still writes'; end if;
end;
$$;
reset role;

update public.wedding_settings set mostrar_programa = false where wedding_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
set local role anon;
do $$
begin
  if exists (select 1 from public.wedding_program_items where title = 'Program') then
    raise exception 'Hidden program remains public'; end if;
end;
$$;
reset role;
rollback;
