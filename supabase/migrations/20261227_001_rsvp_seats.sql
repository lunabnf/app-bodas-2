-- Replace the 002 function in place to preserve grants and callers.
begin;
create or replace function app_private.merge_guest_changes(d jsonb, changes jsonb, guest jsonb)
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
    -- A non-attending holder still manages the invitation for the children.
    if previous->>'personaEstado'='cancelada' then
      previous := (previous - 'mesa' - 'ceremonySeat') || '{"assignmentState":"sin_asignar"}'::jsonb;
    end if;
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
  with attending as (
    select g->>'token' as guest_token
    from jsonb_array_elements(d->'wedding.invitados') g
    where g->>'estado' <> 'rechazado' and g->>'personaEstado' is distinct from 'cancelada'
  )
  select coalesce(jsonb_agg(t || jsonb_build_object(
    'captainToken', case when t->>'captainToken' in (select guest_token from attending)
                         then t->'captainToken' else 'null'::jsonb end,
    'invitadosTokens', coalesce((
      select jsonb_agg(v order by pos)
      from jsonb_array_elements_text(coalesce(t->'invitadosTokens','[]')) with ordinality as seats(v,pos)
      where v in (select guest_token from attending)
    ), '[]'::jsonb)
  ) order by idx),'[]'::jsonb) into next_rows
  from jsonb_array_elements(coalesce(d->'wedding.tables','[]')) with ordinality as tables(t,idx);
  d := jsonb_set(d,array['wedding.tables'],next_rows);
 end if;
 d := jsonb_set(d,array['wedding_actividad'],coalesce(d->'wedding_actividad','[]') || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'timestamp',stamp,'tipo','cambio_invitado','mensaje','Un invitado actualizó su participación','tokenInvitado',token)));
 return d;
end;
$$;
commit;
