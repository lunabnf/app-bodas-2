-- Textos y precios comerciales compartidos entre dispositivos. Requiere 20261211_001.
-- No importa contenido de ningún navegador. Sin filas, la web usa los textos del código.
-- Reversión: supabase/rollback/20261229110000_platform_content.sql
begin;

create table public.platform_content (
  key text primary key check (key in ('marketing','pricing')),
  revision bigint not null default 1,
  -- null: textos por defecto. La fila se conserva para que la revisión no retroceda.
  content jsonb check (content is null or jsonb_typeof(content) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.platform_content enable row level security;
revoke all on public.platform_content from public, anon, authenticated;
-- Acceso solo mediante las dos funciones siguientes.

create function public.get_platform_content(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(
  (select jsonb_build_object('revision',c.revision,'content',c.content) from public.platform_content c where c.key=p_key),
  '{"revision":0,"content":null}'::jsonb)
$$;

create function public.save_platform_content(p_key text, p_revision bigint, p_content jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare saved public.platform_content%rowtype;
begin
 if not app_private.is_platform_admin() then raise exception 'No autorizado' using errcode='42501'; end if;
 if octet_length(p_content::text) > 262144 then raise exception 'El contenido es demasiado grande'; end if;
 if p_revision = 0 then
  insert into public.platform_content(key,content,updated_by) values(p_key,p_content,auth.uid())
  on conflict (key) do nothing returning * into saved;
 else
  update public.platform_content set content=p_content,revision=revision+1,updated_at=now(),updated_by=auth.uid()
  where key=p_key and revision=p_revision returning * into saved;
 end if;
 if saved.key is null then raise exception 'revision conflict' using errcode='40001'; end if;
 return jsonb_build_object('revision',saved.revision,'content',saved.content);
end; $$;

revoke all on function public.get_platform_content(text),public.save_platform_content(text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.get_platform_content(text) to anon,authenticated;
grant execute on function public.save_platform_content(text,bigint,jsonb) to authenticated;
commit;
