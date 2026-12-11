begin;

alter table public.weddings add column plan text not null default 'free' check (plan in ('free','pro','premium'));
alter table public.weddings add column admin_email text not null default '';
create table public.wedding_state (
  wedding_id uuid primary key references public.weddings(id) on delete cascade,
  revision bigint not null default 0,
  documents jsonb not null default '{}'::jsonb check (jsonb_typeof(documents) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.wedding_state enable row level security;
revoke all on public.wedding_state from public, anon, authenticated;
-- Access only through the bounded, versioned RPCs below.

create table app_private.wedding_assets (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings(id) on delete cascade,
  kind text not null check (kind in ('photo','file')),
  owner_token text,
  name text not null,
  mime text not null,
  bytes bytea not null check (octet_length(bytes) <= 8388608),
  created_at timestamptz not null default now()
);
alter table app_private.wedding_assets enable row level security;
revoke all on app_private.wedding_assets from public, anon, authenticated;

-- Preserve previously deployed settings/program; legacy tables become read-only archives.
create function app_private.initialize_wedding_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.wedding_state(wedding_id,documents) values(new.id,jsonb_build_object(
 'wedding.chat.rooms',jsonb_build_array(jsonb_build_object('id','general','name','General','description','Sala principal para toda la boda.','audience','all','createdAt',0,'updatedAt',0)))) on conflict do nothing;
 return new;
end; $$;
create trigger initialize_wedding_state after insert on public.weddings for each row execute function app_private.initialize_wedding_state();
insert into public.wedding_state(wedding_id,documents)
select w.id,jsonb_build_object(
 'wedding.chat.rooms','[{"id":"general","name":"General","description":"Sala principal para toda la boda.","audience":"all","createdAt":0,"updatedAt":0}]'::jsonb,
 'wedding.settings',jsonb_build_object('novio',coalesce(s.novio,''),'novia',coalesce(s.novia,''),'fecha',coalesce(s.fecha,''),'hora',coalesce(s.hora,''),'ubicacion','','color','#ffffff','mensajeInvitacion','','portada',s.portada,'mostrarPrograma',coalesce(s.mostrar_programa,true),'mostrarMesas',coalesce(s.mostrar_mesas,true),'guestHome',jsonb_build_object('tituloPrincipal',coalesce(s.guest_home_title,w.couple_label,w.event_name),'subtituloBienvenida',coalesce(s.guest_home_subtitle,''))),
 'wedding.programa',jsonb_build_object('config','{"tituloSeccion":"Programa del día","subtituloSeccion":""}'::jsonb,'items',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'hora',coalesce(to_char(p.starts_at,'HH24:MI'),''),'titulo',p.title,'descripcion',coalesce(p.description,''),'ubicacion',coalesce(p.location,''),'visible',true,'orden',p.sort_order)) from public.wedding_program_items p where p.wedding_id=w.id),'[]')))
from public.weddings w left join public.wedding_settings s on s.wedding_id=w.id;
revoke all on function app_private.initialize_wedding_state() from public,anon,authenticated;
revoke all on public.wedding_settings,public.wedding_program_items from anon,authenticated;
revoke all on public.weddings from anon,authenticated;
grant select(id,slug,event_name,couple_label,wedding_date,status,created_at,updated_at) on public.weddings to anon,authenticated;

create function app_private.event_guest(d jsonb, token text) returns jsonb
language sql stable set search_path = '' as $$
 select g from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) g
 where g->>'token' = token and length(token) >= 32
   and g->>'tipo' = 'Adulto' and coalesce(g->>'estado','') <> 'rechazado'
   and coalesce(g->>'accessState','codigo_disponible') not in ('bloqueado','no_permitido') limit 1
$$;
create function app_private.guest_participates(d jsonb, guest jsonb) returns boolean
language sql stable set search_path='' as $$
 select guest is not null and guest->>'estado'='confirmado' and
 (guest->>'invitationRole'='acompanante' or exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.invitations','[]')) x where x->>'holderToken'=guest->>'token' and x->>'status' in ('confirmada','modificada')))
$$;
create function app_private.room_allowed(room jsonb, guest jsonb) returns boolean
language sql immutable set search_path = '' as $$
 select case room->>'audience'
  when 'all' then true when 'adults' then guest->>'tipo' = 'Adulto'
  when 'children' then guest->>'tipo' = 'Niño'
  when 'groups' then coalesce(room->'allowedGroups','[]') ? (guest->>'grupoTipo')
  when 'age_range' then coalesce((guest->>'edad')::numeric,-1) between coalesce((room->>'minAge')::numeric,0) and coalesce((room->>'maxAge')::numeric,200)
  else false end
$$;

create function app_private.public_event_documents(d jsonb, guest jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
 result jsonb := '{}'; k text; own_tokens jsonb; rooms jsonb; token text := guest->>'token';
 settings jsonb := d->'wedding.settings'; tables_visible boolean;
begin
 foreach k in array array['wedding.settings','wedding.appearance','wedding.ceremony.layout'] loop
  if d ? k then result := result || jsonb_build_object(k,d->k); end if;
 end loop;
 if coalesce((settings->>'mostrarPrograma')::boolean,true) then
  result := result || jsonb_build_object('wedding.programa', jsonb_build_object('config',coalesce(d->'wedding.programa'->'config','{"tituloSeccion":"Programa del día","subtituloSeccion":""}'), 'items',coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(d->'wedding.programa'->'items','[]')) x where coalesce((x->>'visible')::boolean,true)),'[]')));
 end if;
 result := result || jsonb_build_object('wedding.alojamientos', coalesce((select jsonb_agg(x - 'notasPrivadas') from jsonb_array_elements(coalesce(d->'wedding.alojamientos','[]')) x where coalesce((x->>'visible')::boolean,true)),'[]'));
 result := result || jsonb_build_object('wedding.transportes', coalesce((select jsonb_agg(x || '{"notas":""}'::jsonb) from jsonb_array_elements(coalesce(d->'wedding.transportes','[]')) x where x->>'estado' in ('activo','completo')),'[]'), 'wedding.transportes.notices',coalesce(d->'wedding.transportes.notices','[]'));
 if guest is null then return result; end if;
 select coalesce(jsonb_agg(g->>'token'),'[]') into own_tokens from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) g
 where g->>'token'=token or (coalesce(guest->>'invitationRole','titular')='titular' and g->>'invitationToken'=token);
 result := result || jsonb_build_object('wedding.invitados', coalesce((select jsonb_agg(case when coalesce(guest->>'invitationRole','titular')='acompanante' then (g - 'notaPrivada' - 'invitationToken') else g - 'notaPrivada' end) from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) g where own_tokens ? (g->>'token')),'[]'));
 result := result || jsonb_build_object('wedding.invitations', coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(d->'wedding.invitations','[]')) x where x->>'holderToken'=token),'[]'), 'wedding.rsvps',coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(d->'wedding.rsvps','[]')) x where x->>'guestToken'=token),'[]'));
 if not app_private.guest_participates(d,guest) then return result; end if;
 tables_visible := coalesce((settings->>'mostrarMesas')::boolean,true) and coalesce(settings->>'mesasVisibilityMode','visible') <> 'hidden'
   and (coalesce(settings->>'mesasVisibilityMode','visible') <> 'scheduled' or (settings->>'mesasPublishAt')::timestamptz <= now());
 if tables_visible then
  result := result || jsonb_build_object('wedding.tables',coalesce((select jsonb_agg(x || jsonb_build_object('invitadosTokens',coalesce((select jsonb_agg(t) from jsonb_array_elements_text(coalesce(x->'invitadosTokens','[]')) t where own_tokens ? t),'[]'),'captainToken',case when own_tokens ? (x->>'captainToken') then x->'captainToken' else 'null'::jsonb end)) from jsonb_array_elements(coalesce(d->'wedding.tables','[]')) x),'[]'));
 end if;
 foreach k in array array['wedding.alojamientos.requests','wedding.transportes.requests'] loop
  result := result || jsonb_build_object(k,coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(d->k,'[]')) x where x->>'guestToken'=token),'[]'));
 end loop;
 select coalesce(jsonb_agg(x),'[]') into rooms from jsonb_array_elements(coalesce(d->'wedding.chat.rooms','[]')) x where app_private.room_allowed(x,guest);
 result := result || jsonb_build_object('wedding.chat.rooms',rooms, 'wedding.chat.messages',coalesce((select jsonb_agg(case when x->>'authorToken'=token then x else x - 'authorToken' end) from jsonb_array_elements(coalesce(d->'wedding.chat.messages','[]')) x where exists (select 1 from jsonb_array_elements(rooms) r where r->>'id'=x->>'roomId')),'[]'));
 result := result || jsonb_build_object('wedding_musica',coalesce((select jsonb_agg(case when x->>'proposerGuestToken'=token then x else x || jsonb_build_object('proposerGuestToken','other') end) from jsonb_array_elements(coalesce(d->'wedding_musica','[]')) x where coalesce((x->>'visible')::boolean,true)),'[]'));
 result := result || jsonb_build_object('wedding_musica_votes',coalesce((select jsonb_agg(case when x->>'guestToken'=token then x else x || jsonb_build_object('guestToken','other:' || (x->>'id')) end) from jsonb_array_elements(coalesce(d->'wedding_musica_votes','[]')) x),'[]'));
 result := result || jsonb_build_object('wedding.fotos.invitados',coalesce((select jsonb_agg(case when x->>'uploadedByToken'=token then x else x - 'uploadedByToken' end) from jsonb_array_elements(coalesce(d->'wedding.fotos.invitados','[]')) x),'[]'));
 return result;
end;
$$;

create function public.get_wedding_state(p_slug text, p_admin boolean default false, p_token text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w public.weddings%rowtype; s public.wedding_state%rowtype; g jsonb; d jsonb;
begin
 select * into w from public.weddings where slug=lower(trim(p_slug));
 if not found then raise exception 'Boda no disponible'; end if;
 select * into s from public.wedding_state where wedding_id=w.id;
 d := coalesce(s.documents,'{}');
 if p_admin then
  if not app_private.can_manage_wedding(w.id) then raise exception 'No autorizado' using errcode='42501'; end if;
 else
  if w.status <> 'active' then raise exception 'Boda no disponible'; end if;
  if p_token is not null then
   g := app_private.event_guest(d,p_token);
   if g is null then raise exception 'Invitación no disponible' using errcode='42501'; end if;
  end if;
  d := app_private.public_event_documents(d,g);
 end if;
 return jsonb_build_object('wedding',jsonb_build_object('id',w.id,'slug',w.slug,'coupleLabel',coalesce(w.couple_label,w.event_name),'plan',w.plan),'revision',coalesce(s.revision,0),'documents',d);
end;
$$;

-- Merge a guest-owned collection without replacing another guest's records.
create function app_private.merge_owned_rows(old_rows jsonb, proposed jsonb, owner_key text, token text, append_only boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare result jsonb := '[]'; row jsonb; old_row jsonb;
begin
 for row in select value from jsonb_array_elements(coalesce(old_rows,'[]')) loop
  if row->>owner_key is distinct from token or append_only then result := result || jsonb_build_array(row); end if;
 end loop;
 for row in select value from jsonb_array_elements(proposed) loop
  select value into old_row from jsonb_array_elements(coalesce(old_rows,'[]')) where value->>'id'=row->>'id';
  if row->>owner_key is distinct from token then continue; end if;
  if old_row is not null and old_row->>owner_key is distinct from token then raise exception 'Registro de otro invitado' using errcode='42501'; end if;
  if append_only and old_row is not null then
   if row is distinct from old_row then raise exception 'No se permite editar mensajes' using errcode='42501'; end if;
   continue;
  end if;
  result := result || jsonb_build_array(row);
 end loop;
 return result;
end;
$$;

-- Reject malformed guest values before they can poison shared collections.
create function app_private.validate_guest_row(p_row jsonb) returns void
language plpgsql set search_path='' as $$
declare k text; v jsonb; item jsonb; expected text;
begin
 if jsonb_typeof(p_row)<>'object' then raise exception 'Registro inválido'; end if;
 for k,v in select * from jsonb_each(p_row) loop
  if k=any(array['edad','createdAt','updatedAt','timestamp','size','persons','seats','peopleCount','offeredSeats','responseCount','firstRespondedAt','adultos','ninos','legacyVotesBase','row','seat','capacidad','orden']) then expected:='number';
  elsif k=any(array['esAdulto','active','visible','needsLodging','interested','needsTransport','reducedMobility','childSeat','hasCarOffer','accessEnabled','collapsed']) then expected:='boolean';
  elsif k=any(array['linkedGuestTokens','alergias','invitadosTokens','attendees','detalles']) then expected:='array';
  elsif k='ceremonySeat' then expected:='object';
  else expected:='string'; end if;
  if v='null'::jsonb and k in ('captainToken','accommodationId','lodgingId') then continue; end if;
  if jsonb_typeof(v)<>expected then raise exception 'Tipo inválido para %',k; end if;
  if expected='number' and ((v::text)::numeric<0 or (v::text)::numeric>9007199254740991) then raise exception 'Número fuera de rango'; end if;
  if expected='string' and length(v::text)>10000 then raise exception 'Texto demasiado largo'; end if;
  if expected='object' then perform app_private.validate_guest_row(v); end if;
  if expected='array' then
   for item in select * from jsonb_array_elements(v) loop
    if k in ('attendees','detalles') then perform app_private.validate_guest_row(item);
    elsif jsonb_typeof(item)<>'string' then raise exception 'Lista inválida'; end if;
   end loop;
  end if;
 end loop;
 if p_row ? 'personaEstado' and p_row->>'personaEstado' not in ('creada','confirmada','cancelada','incompleta') then raise exception 'Estado personal inválido'; end if;
 if p_row ? 'menuEstado' and p_row->>'menuEstado' not in ('sin_definir','adulto','infantil','especial') then raise exception 'Menú inválido'; end if;
 if p_row ? 'estado' and p_row->>'estado' not in ('pendiente','confirmado','rechazado') then raise exception 'Asistencia inválida'; end if;
end; $$;

create function app_private.merge_guest_changes(d jsonb, changes jsonb, guest jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare k text; value jsonb; row jsonb; previous jsonb; next_rows jsonb; token text:=guest->>'token'; holder boolean:=coalesce(guest->>'invitationRole','titular')='titular'; own_tokens jsonb; allowed text[]; owner_key text; stamp bigint := (extract(epoch from clock_timestamp())*1000)::bigint; known boolean;
begin
 select coalesce(jsonb_agg(g->>'token'),'[]') into own_tokens from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) g where g->>'token'=token or (holder and g->>'invitationToken'=token);
 for k,value in select * from jsonb_each(changes) loop
  if jsonb_typeof(value)='array' and k not in ('wedding.tables','wedding_actividad','wedding.logs') then
   for row in select * from jsonb_array_elements(value) loop perform app_private.validate_guest_row(row); end loop;
  end if;
  if k='wedding.invitados' then
   next_rows := coalesce((select jsonb_agg(g) from jsonb_array_elements(coalesce(d->k,'[]')) g where not (own_tokens ? (g->>'token'))),'[]');
   for row in select * from jsonb_array_elements(value) loop
    select g into previous from jsonb_array_elements(coalesce(d->k,'[]')) g where g->>'token'=row->>'token';
    if previous is not null and not (own_tokens ? (row->>'token')) then raise exception 'Invitado de otra invitación' using errcode='42501'; end if;
    if previous is null and not holder then raise exception 'Solo el titular puede añadir acompañantes' using errcode='42501'; end if;
    perform (row->>'token')::uuid;
    if row->>'tipo' not in ('Adulto','Niño') or coalesce(row->>'nombre','')='' then raise exception 'Invitado inválido'; end if;
    if row ? 'notaPrivada' then raise exception 'Campo privado' using errcode='42501'; end if;
    if previous is null then previous := jsonb_build_object('id',row->>'token','token',row->>'token','invitationToken',token,'invitationRole','acompanante','grupo',guest->>'grupo','grupoTipo',guest->>'grupoTipo'); end if;
    allowed := case when holder then array['nombre','tipo','edad','alergias','intolerancias','estado','personaEstado','accessState','menuEstado'] else array['nombre','alergias','intolerancias','accessState'] end;
    previous := previous || coalesce((select jsonb_object_agg(key,val) from jsonb_each(row) e(key,val) where key=any(allowed)),'{}');
    previous := previous || jsonb_build_object('esAdulto', previous->>'tipo'='Adulto');
    if previous->>'accessState' not in ('activado','codigo_disponible','permitido','bloqueado','no_permitido') then raise exception 'Acceso inválido'; end if;
    if previous->>'estado'='rechazado' then previous := (previous - 'mesa' - 'ceremonySeat') || '{"accessState":"bloqueado","assignmentState":"sin_asignar","personaEstado":"cancelada"}'::jsonb; end if;
    if previous->>'tipo'='Niño' then previous := previous || '{"accessState":"no_permitido"}'::jsonb; end if;
    next_rows := next_rows || jsonb_build_array(previous);
   end loop;
   -- Deletion of a member is not allowed from a partial client snapshot.
   if exists (select 1 from jsonb_array_elements(coalesce(d->k,'[]')) g where own_tokens ? (g->>'token') and not exists (select 1 from jsonb_array_elements(next_rows) n where n->>'token'=g->>'token')) then raise exception 'No se puede eliminar un invitado desde RSVP'; end if;
   d := jsonb_set(d,array[k],next_rows);
  elsif k in ('wedding.invitations','wedding.rsvps') then
   if not holder then raise exception 'Solo el titular puede responder' using errcode='42501'; end if;
   owner_key := case k when 'wedding.invitations' then 'holderToken' else 'guestToken' end;
   if jsonb_array_length(value) <> 1 or value->0->>owner_key is distinct from token then raise exception 'Invitación incorrecta' using errcode='42501'; end if;
   row := value->0;
   if k='wedding.invitations' then
    if not (row ?& array['holderToken','status','linkedGuestTokens','attendees','responseCount','updatedAt']) or row->>'status' not in ('pendiente','respondida','confirmada','rechazada','modificada') then raise exception 'Respuesta inválida'; end if;
    if exists (select 1 from jsonb_array_elements_text(coalesce(row->'linkedGuestTokens','[]')) t where not exists (select 1 from jsonb_array_elements(coalesce(changes->'wedding.invitados',d->'wedding.invitados','[]')) g where g->>'token'=t and (t=token or g->>'invitationToken'=token))) then raise exception 'Acompañante de otra invitación' using errcode='42501'; end if;
   end if;
   if k='wedding.rsvps' and (not (row ?& array['guestToken','guestName','attending','adultos','ninos','detalles','timestamp']) or row->>'attending' not in ('','si','no')) then raise exception 'RSVP inválido'; end if;
   next_rows := coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(d->k,'[]')) x where x->>owner_key <> token),'[]') || jsonb_build_array(row);
   d := jsonb_set(d,array[k],next_rows);
  elsif k in ('wedding.tables','wedding.guest-budget') then
   -- These derived values are never controlled by a guest. Recomputed below.
   continue;
  elsif k in ('wedding_actividad','wedding.logs') then
   -- Client descriptions are not a trusted audit trail; server appends an event.
   continue;
  elsif k in ('wedding.alojamientos.requests','wedding.transportes.requests','wedding_musica','wedding_musica_votes','wedding.chat.messages','wedding.fotos.invitados') then
   if not app_private.guest_participates(d,guest) then raise exception 'Confirma tu asistencia antes de participar' using errcode='42501'; end if;
   owner_key := case k when 'wedding_musica' then 'proposerGuestToken' when 'wedding.chat.messages' then 'authorToken' when 'wedding.fotos.invitados' then 'uploadedByToken' else 'guestToken' end;
   next_rows := '[]';
   for row in select * from jsonb_array_elements(value) loop
    if row->>owner_key is distinct from token then continue; end if;
    select x into previous from jsonb_array_elements(coalesce(d->k,'[]')) x where x->>'id'=row->>'id';
    if previous is not null and previous->>owner_key is distinct from token then raise exception 'Registro de otro invitado' using errcode='42501'; end if;
    if k='wedding.transportes.requests' then
     row := (row - 'assignedTripId') || jsonb_build_object('status',coalesce(previous->>'status','solicitado'));
     if previous ? 'assignedTripId' then row := row || jsonb_build_object('assignedTripId',previous->'assignedTripId'); end if;
     row := row || jsonb_build_object('guestName',guest->>'nombre');
    elsif k='wedding.alojamientos.requests' then row := row || jsonb_build_object('guestName',guest->>'nombre');
    elsif k='wedding_musica' then row := case when previous is not null then previous else row || jsonb_build_object('visible',true,'legacyVotesBase',0) end;
    elsif k='wedding_musica_votes' then
     if not exists(select 1 from jsonb_array_elements(coalesce(d->'wedding_musica','[]')) song where song->>'id'=row->>'proposalId' and coalesce((song->>'visible')::boolean,true)) then raise exception 'Canción no disponible'; end if;
    elsif k='wedding.chat.messages' then
     if not exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.chat.rooms','[]')) room where room->>'id'=row->>'roomId' and app_private.room_allowed(room,guest)) then raise exception 'Sala no autorizada' using errcode='42501'; end if;
     if previous is null then row := row || jsonb_build_object('authorType','guest','authorName',guest->>'nombre','createdAt',stamp); end if;
    elsif k='wedding.fotos.invitados' then row := row || jsonb_build_object('uploadedByName',guest->>'nombre');
    end if;
    next_rows := next_rows || jsonb_build_array(row);
   end loop;
   d := jsonb_set(d,array[k],app_private.merge_owned_rows(d->k,next_rows,owner_key,token,k in ('wedding.chat.messages','wedding_musica')));
  else raise exception 'Documento no autorizado: %',k using errcode='42501';
  end if;
 end loop;
 -- Remove cancelled people from tables, without accepting guest-assigned seats.
 if changes ? 'wedding.invitados' then
  select coalesce(jsonb_agg(t || jsonb_build_object('captainToken',case when exists(select 1 from jsonb_array_elements(d->'wedding.invitados') g where g->>'token'=t->>'captainToken' and g->>'estado'<>'rechazado') then t->'captainToken' else 'null'::jsonb end,'invitadosTokens',coalesce((select jsonb_agg(v) from jsonb_array_elements_text(coalesce(t->'invitadosTokens','[]')) v where exists(select 1 from jsonb_array_elements(d->'wedding.invitados') g where g->>'token'=v and g->>'estado' <> 'rechazado')),'[]'))),'[]') into next_rows from jsonb_array_elements(coalesce(d->'wedding.tables','[]')) t;
  d := jsonb_set(d,array['wedding.tables'],next_rows);
 end if;
 d := jsonb_set(d,array['wedding_actividad'],coalesce(d->'wedding_actividad','[]') || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'timestamp',stamp,'tipo','cambio_invitado','mensaje','Un invitado actualizó su participación','tokenInvitado',token)));
 return d;
end;
$$;

create function public.save_wedding_state(p_wedding_id uuid, p_revision bigint, p_changes jsonb, p_admin boolean default false, p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.wedding_state%rowtype; w public.weddings%rowtype; d jsonb; g jsonb; k text; value jsonb; row jsonb;
begin
 select * into w from public.weddings where id=p_wedding_id for update;
 if not found then raise exception 'Boda no disponible'; end if;
 select * into s from public.wedding_state where wedding_id=p_wedding_id;
 d := coalesce(s.documents,'{}');
 if p_admin then
  if not app_private.can_manage_wedding(p_wedding_id) then raise exception 'No autorizado' using errcode='42501'; end if;
 else
  g := app_private.event_guest(d,p_token);
  if w.status <> 'active' or g is null then raise exception 'Invitación no disponible' using errcode='42501'; end if;
 end if;
 if coalesce(s.revision,0) <> p_revision then raise exception 'revision conflict' using errcode='40001'; end if;
 if jsonb_typeof(p_changes) <> 'object' or octet_length(p_changes::text)>8388608 then raise exception 'Cambios inválidos o demasiado grandes'; end if;
 for k,value in select * from jsonb_each(p_changes) loop
  if not(k=any(array['wedding.settings','wedding.appearance','wedding.programa','wedding.invitados','wedding.tables','wedding.invitations','wedding.rsvps','wedding.ceremony.layout','wedding.gestion','wedding.guest-budget','wedding.budget.document','wedding.alojamientos','wedding.alojamientos.requests','wedding.transportes','wedding.transportes.requests','wedding.transportes.notices','wedding_musica','wedding_musica_votes','wedding.chat.rooms','wedding.chat.messages','wedding.fotos.invitados','wedding.archivos','wedding_actividad','wedding.logs'])) then raise exception 'Documento desconocido'; end if;
  if k=any(array['wedding.settings','wedding.appearance','wedding.programa','wedding.ceremony.layout','wedding.gestion','wedding.guest-budget','wedding.budget.document']) then
   if jsonb_typeof(value)<>'object' then raise exception 'Documento inválido'; end if;
  else
   if jsonb_typeof(value)<>'array' or jsonb_array_length(value)>10000 then raise exception 'Colección inválida'; end if;
  end if;
 end loop;
 d := case when p_admin then d || p_changes else app_private.merge_guest_changes(d,p_changes,g) end;
 for k,value in select * from jsonb_each(d) loop
  if jsonb_typeof(value)='array' and k not in ('wedding.invitations','wedding.rsvps') then
   if exists(select 1 from jsonb_array_elements(value) x where coalesce(x->>'id','')='') or
      (select count(*) from jsonb_array_elements(value)) <> (select count(distinct x->>'id') from jsonb_array_elements(value) x) then raise exception 'Identificadores inválidos o duplicados'; end if;
  end if;
 end loop;
 if exists(select 1 from jsonb_array_elements(coalesce(d->'wedding_musica_votes','[]')) x group by x->>'guestToken',x->>'proposalId' having count(*)>1) then raise exception 'Voto duplicado'; end if;

 if p_changes ? 'wedding.invitados' then
  d := jsonb_set(d,array['wedding.guest-budget'],(select jsonb_build_object('adultosConfirmados',a,'ninosConfirmados',c,'totalConfirmados',a+c,'costeAdulto',120,'costeNino',60,'totalEstimado',a*120+c*60,'updatedAt',(extract(epoch from now())*1000)::bigint)
   from (select count(*) filter(where x->>'tipo'='Adulto') a,count(*) filter(where x->>'tipo'='Niño') c from jsonb_array_elements(d->'wedding.invitados') x where x->>'estado'='confirmado' and coalesce(x->>'personaEstado','')<>'cancelada') counts));
 end if;
 -- UUID invitation tokens, unique within this wedding, never numeric demo tokens.
 if exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) x where coalesce(x->>'token','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then raise exception 'Token de invitación inválido'; end if;
 if (select count(*) from jsonb_array_elements(coalesce(d->'wedding.invitados','[]'))) <> (select count(distinct x->>'token') from jsonb_array_elements(coalesce(d->'wedding.invitados','[]')) x) then raise exception 'Tokens duplicados'; end if;
 foreach k in array array['wedding.fotos.invitados','wedding.archivos'] loop
  for row in select * from jsonb_array_elements(coalesce(d->k,'[]')) loop
   if not exists(select 1 from app_private.wedding_assets a where a.id::text=row->>'assetId' and a.wedding_id=p_wedding_id and a.kind=case k when 'wedding.archivos' then 'file' else 'photo' end and (p_admin or row->>'uploadedByToken' is distinct from p_token or a.owner_token=p_token)) then raise exception 'Archivo de otra boda o inexistente'; end if;
  end loop;
 end loop;
 insert into public.wedding_state(wedding_id,documents,revision) values(p_wedding_id,d,p_revision+1)
 on conflict(wedding_id) do update set documents=excluded.documents,revision=excluded.revision,updated_at=now();
 -- Removing metadata also removes its bytes, within the same transaction.
 delete from app_private.wedding_assets a where a.wedding_id=p_wedding_id
 and exists(select 1 from jsonb_array_elements(coalesce(s.documents->'wedding.fotos.invitados','[]') || coalesce(s.documents->'wedding.archivos','[]')) x where x->>'assetId'=a.id::text)
 and not exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.fotos.invitados','[]') || coalesce(d->'wedding.archivos','[]')) x where x->>'assetId'=a.id::text);
 return jsonb_build_object('revision',p_revision+1,'documents',case when p_admin then d else app_private.public_event_documents(d,g) end);
end;
$$;

create function public.put_wedding_asset(p_wedding_id uuid,p_kind text,p_name text,p_mime text,p_base64 text,p_token text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare d jsonb; g jsonb; asset_id uuid;
begin
 if p_kind not in ('photo','file') or length(p_base64)>11184812 then raise exception 'Archivo demasiado grande (máximo 8 MB)'; end if;
 if not app_private.can_manage_wedding(p_wedding_id) then
  select s.documents into d from public.wedding_state s join public.weddings w on w.id=s.wedding_id where w.id=p_wedding_id and w.status='active';
  g:=app_private.event_guest(coalesce(d,'{}'),p_token);
  if not app_private.guest_participates(d,g) or p_kind<>'photo' then raise exception 'No autorizado' using errcode='42501'; end if;
 end if;
 if p_kind='photo' and p_mime not in ('image/jpeg','image/png','image/webp','image/gif') then raise exception 'Formato de foto no admitido'; end if;
 insert into app_private.wedding_assets(wedding_id,kind,owner_token,name,mime,bytes)
 values(p_wedding_id,p_kind,p_token,left(p_name,255),p_mime,decode(p_base64,'base64')) returning id into asset_id;
 return asset_id;
end;
$$;
create function public.get_wedding_asset(p_wedding_id uuid,p_id uuid,p_token text default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare a app_private.wedding_assets%rowtype; d jsonb; g jsonb;
begin
 select * into a from app_private.wedding_assets where id=p_id and wedding_id=p_wedding_id;
 if not found then raise exception 'Archivo no disponible'; end if;
 if not app_private.can_manage_wedding(p_wedding_id) then
  select s.documents into d from public.wedding_state s join public.weddings w on w.id=s.wedding_id where w.id=p_wedding_id and w.status='active';
  g:=app_private.event_guest(coalesce(d,'{}'),p_token);
  if not app_private.guest_participates(d,g) or a.kind<>'photo' or not exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.fotos.invitados','[]')) x where x->>'assetId'=p_id::text) then raise exception 'No autorizado' using errcode='42501'; end if;
 end if;
 return 'data:' || a.mime || ';base64,' || replace(encode(a.bytes,'base64'),E'\n','');
end;
$$;
create function public.delete_unused_wedding_asset(p_wedding_id uuid,p_id uuid,p_token text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
 perform id from public.weddings where id=p_wedding_id for update;
 select documents into d from public.wedding_state where wedding_id=p_wedding_id;
 if exists(select 1 from jsonb_array_elements(coalesce(d->'wedding.fotos.invitados','[]') || coalesce(d->'wedding.archivos','[]')) x where x->>'assetId'=p_id::text) then return; end if;
 delete from app_private.wedding_assets where id=p_id and wedding_id=p_wedding_id
 and (app_private.can_manage_wedding(p_wedding_id) or (owner_token=p_token and app_private.event_guest(coalesce(d,'{}'),p_token) is not null));
end;
$$;

revoke all on function app_private.validate_guest_row(jsonb) from public,anon,authenticated;
revoke all on function app_private.guest_participates(jsonb,jsonb) from public,anon,authenticated;
revoke all on function app_private.event_guest(jsonb,text), app_private.room_allowed(jsonb,jsonb), app_private.public_event_documents(jsonb,jsonb), app_private.merge_owned_rows(jsonb,jsonb,text,text,boolean), app_private.merge_guest_changes(jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.get_wedding_state(text,boolean,text),public.save_wedding_state(uuid,bigint,jsonb,boolean,text),public.put_wedding_asset(uuid,text,text,text,text,text),public.get_wedding_asset(uuid,uuid,text),public.delete_unused_wedding_asset(uuid,uuid,text) from public;
grant execute on function public.get_wedding_state(text,boolean,text),public.save_wedding_state(uuid,bigint,jsonb,boolean,text),public.put_wedding_asset(uuid,text,text,text,text,text),public.get_wedding_asset(uuid,uuid,text),public.delete_unused_wedding_asset(uuid,uuid,text) to anon,authenticated;

create function app_private.owner_event_json(w public.weddings) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',w.id,'slug',w.slug,'coupleLabel',coalesce(w.couple_label,w.event_name),'plan',w.plan,'status',w.status,'adminEmail',w.admin_email,'createdAt',(extract(epoch from w.created_at)*1000)::bigint,'updatedAt',(extract(epoch from w.updated_at)*1000)::bigint)
$$;
create function public.manage_wedding(p_action text,p_id uuid default null,p_input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare w public.weddings%rowtype; member_id uuid; platform boolean:=app_private.is_platform_admin();
begin
 if auth.uid() is null or (p_action<>'create' and not platform) then raise exception 'Inicia sesión con una cuenta autorizada' using errcode='42501'; end if;
 if p_action='list' then return coalesce((select jsonb_agg(app_private.owner_event_json(x) order by x.created_at desc) from public.weddings x),'[]'); end if;
 if p_action in ('status','duplicate','delete') then
  select * into w from public.weddings where id=p_id for update;
  if not found then raise exception 'Boda no disponible'; end if;
 end if;
 if p_action='status' then
  update public.weddings set status=p_input->>'status',updated_at=now() where id=p_id returning * into w;
 elsif p_action='delete' then
  delete from public.weddings where id=p_id;
  return 'null'::jsonb;
 elsif p_action in ('create','duplicate') then
  if p_action='duplicate' then
   p_input:=jsonb_build_object('coupleLabel',w.couple_label || ' (Copia)','slug',w.slug || '-copy-' || substr(gen_random_uuid()::text,1,8),'plan',w.plan,'adminEmail',w.admin_email);
  end if;
  if length(trim(coalesce(p_input->>'coupleLabel','')))<1 then raise exception 'Nombre requerido'; end if;
  insert into public.weddings(slug,event_name,couple_label,plan,admin_email)
  values(p_input->>'slug',left(p_input->>'coupleLabel',200),left(p_input->>'coupleLabel',200),case when platform then coalesce(p_input->>'plan','free') else 'free' end,coalesce(p_input->>'adminEmail','')) returning * into w;
  -- Contact email never grants a role. Platform operators assign memberships separately.
  insert into app_private.wedding_admins(wedding_id,user_id) values(w.id,auth.uid());
 else raise exception 'Operación inválida'; end if;
 return app_private.owner_event_json(w);
end; $$;
revoke all on function app_private.owner_event_json(public.weddings) from public,anon,authenticated;
revoke all on function public.manage_wedding(text,uuid,jsonb) from public;
grant execute on function public.manage_wedding(text,uuid,jsonb) to authenticated;
commit;
