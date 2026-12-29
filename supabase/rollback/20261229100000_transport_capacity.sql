-- Revierte 20261229100000: restaura save_wedding_state de 20261211_002 y retira el aforo.
-- Los datos guardados siguen siendo válidos. No ejecutar como migración.
begin;
create or replace function public.save_wedding_state(p_wedding_id uuid, p_revision bigint, p_changes jsonb, p_admin boolean default false, p_token text default null)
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
drop function app_private.settle_transport(jsonb,jsonb,boolean);
drop function app_private.transport_occupancy(jsonb);
commit;
