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
update public.wedding_state set documents = '{"wedding.programa":{"items":[{"title":"Program","visible":true}]}}'
 where wedding_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
insert into app_private.wedding_admins values
 ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into app_private.platform_admins values ('33333333-3333-4333-8333-333333333333');

set local role anon;
do $$
begin
  if (select count(*) from public.weddings where slug like 'security-test-%') <> 1 then
    raise exception 'Anonymous reader can see private weddings'; end if;
  if public.get_wedding_state('security-test-public') #>> '{documents,wedding.programa,items,0,title}' is distinct from 'Program' then
    raise exception 'Public program missing'; end if;
  begin
    perform * from public.wedding_program_items;
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.wedding_state;
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_wedding_state('cccccccc-cccc-4ccc-8ccc-cccccccccccc',0,'{"wedding.settings":{"novio":"OK"}}',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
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
  begin
    update public.wedding_settings set novio='Bad' where wedding_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    update public.wedding_settings set novio='Bad' where wedding_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    delete from public.weddings where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.wedding_state;
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.manage_wedding('list');
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.get_wedding_state('security-test-b',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_wedding_state('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',0,'{"wedding.settings":{"novio":"OK"}}',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  perform public.save_wedding_state('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',0,'{"wedding.settings":{"novio":"OK"}}',true);
  if public.get_wedding_state('security-test-a',true) #>> '{documents,wedding.settings,novio}' is distinct from 'OK' then
    raise exception 'Member RPC write missing'; end if;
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
  begin
    update public.wedding_settings set novio='Outsider';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_wedding_state('cccccccc-cccc-4ccc-8ccc-cccccccccccc',0,'{"wedding.settings":{"novio":"OK"}}',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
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
  begin
    update public.wedding_settings set novio='Platform';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    insert into public.weddings(slug,event_name) values ('security-test-direct','Bad');
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  perform public.save_wedding_state('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',0,'{"wedding.settings":{"novio":"OK"}}',true);
  if public.get_wedding_state('security-test-b',true) #>> '{documents,wedding.settings,novio}' is distinct from 'OK' then
    raise exception 'Platform write missing'; end if;
  perform public.manage_wedding('create',null,'{"slug":"security-test-created","coupleLabel":"Created"}');
  if not exists(select 1 from public.weddings where slug='security-test-created') then
    raise exception 'Creation missing'; end if;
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
  begin
    update public.wedding_settings set novio='Revoked';
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_wedding_state('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,'{"wedding.settings":{"novio":"OK"}}',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
  begin
    perform public.get_wedding_state('security-test-a',true);
    raise exception 'Unexpected permission at %', current_user;
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

update public.wedding_state set documents = documents || '{"wedding.settings":{"mostrarPrograma":false}}'
 where wedding_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
set local role anon;
do $$
begin
  if (public.get_wedding_state('security-test-public')->'documents') ? 'wedding.programa' then
    raise exception 'Hidden program remains public'; end if;
end;
$$;
reset role;
rollback;
