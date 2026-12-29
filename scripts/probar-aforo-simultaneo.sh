#!/usr/bin/env bash
# Dos invitados piden a la vez la última plaza, con dos conexiones PostgreSQL reales.
# Crea un servidor temporal sin red y lo borra al acabar. No admite destinos: nunca toca staging.
# Uso: PG_BIN=/usr/lib/postgresql/16/bin scripts/probar-aforo-simultaneo.sh
set -euo pipefail

PG_BIN=${PG_BIN:-$(dirname "$(command -v initdb || echo /usr/lib/postgresql/16/bin/initdb)")}
[[ $EUID -ne 0 ]] || { echo "PostgreSQL no arranca como root. Ejecuta el script con otro usuario." >&2; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap '"$PG_BIN/pg_ctl" -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

"$PG_BIN/initdb" -D "$tmp/db" -A trust -U postgres --locale=C -E UTF8 >/dev/null
"$PG_BIN/pg_ctl" -D "$tmp/db" -o "-k $tmp -c listen_addresses=''" -l "$tmp/log" -w start >/dev/null
sql() { "$PG_BIN/psql" -X -qAt -v ON_ERROR_STOP=1 -h "$tmp" -U postgres -d postgres "$@"; }

sql <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema auth, public to anon, authenticated;
SQL
for migration in "$root"/supabase/migrations/*.sql; do sql -f "$migration" >/dev/null 2>"$tmp/err" || { cat "$tmp/err" >&2; exit 1; }; done

BODA=c0000000-0000-4000-8000-00000000000a
A=a0000000-0000-4000-8000-000000000001
B=b0000000-0000-4000-8000-000000000002
sql <<SQL
insert into public.weddings(id,slug,event_name,status) values('$BODA','aforo','Aforo','active');
update public.wedding_state set documents = documents || jsonb_build_object(
 'wedding.transportes','[{"id":"bus","estado":"activo","plazasDisponibles":1}]'::jsonb,
 'wedding.invitados',(select jsonb_agg(jsonb_build_object('id',t,'token',t,'nombre',t,'tipo','Adulto','estado','confirmado','invitationRole','titular','invitationToken',t,'accessState','activado')) from unnest(array['$A','$B']) t),
 'wedding.invitations',(select jsonb_agg(jsonb_build_object('holderToken',t,'status','confirmada')) from unnest(array['$A','$B']) t))
where wedding_id='$BODA';
SQL

# Mantiene la transacción abierta un segundo para que la otra conexión llegue mientras tanto.
reserve() { # token, revisión, espera
  sql -c "begin; set local role anon; select public.save_wedding_state('$BODA',$2,jsonb_build_object('wedding.transportes.requests',jsonb_build_array(jsonb_build_object('id','$1-bus','guestToken','$1','transportId','bus','seats',1,'needsTransport',true)))
    ,false,'$1')->>'revision'; select pg_sleep($3); commit;" 2>&1 || true
}
reserve "$A" 0 1 >"$tmp/a" & first=$!
sleep 0.3
start=$(date +%s%N); reserve "$B" 0 0 >"$tmp/b"; waited=$(( ($(date +%s%N) - start) / 1000000 ))
wait "$first"

grep -q '^1$' "$tmp/a" || { echo "FALLO: la primera solicitud no se guardó"; cat "$tmp/a"; exit 1; }
grep -q 'revision conflict' "$tmp/b" || { echo "FALLO: la segunda no detectó el conflicto"; cat "$tmp/b"; exit 1; }
(( waited > 400 )) || { echo "FALLO: las solicitudes no coincidieron (${waited} ms)"; exit 1; }
# La aplicación recarga y reintenta una vez con la revisión nueva.
reserve "$B" 1 0 >"$tmp/retry"
grep -q 'Quedan 0' "$tmp/retry" || { echo "FALLO: el reintento no comprobó el aforo"; cat "$tmp/retry"; exit 1; }
result=$(sql -c "select revision || ' ' || jsonb_array_length(documents->'wedding.transportes.requests') || ' ' || (documents->'wedding.transportes'->0->>'plazasOcupadas') from public.wedding_state where wedding_id='$BODA'")
[[ $result == "1 1 1" ]] || { echo "FALLO: estado final $result"; exit 1; }
echo "Correcto: una reserva guardada, la otra esperó ${waited} ms y fue rechazada por aforo."
