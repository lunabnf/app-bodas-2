#!/bin/bash
# Copia lógica de App Bodas. No instala nada ni modifica la base de origen.
set -euo pipefail
umask 077
export PATH="$HOME/.local/app-bodas-pg17/bin:/opt/homebrew/opt/libpq/bin:$PATH"

fail() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
  fail "Uso: $0 crear HOST USUARIO DIRECTORIO IDENTIDAD_AGE | verificar COPIA IDENTIDAD_AGE"
}
verify() {
  age -d -i "$2" "$1" | pg_restore --file=/dev/null
}
case "${1:-}" in
  verificar)
    [[ $# == 3 ]] || usage
    verify "$2" "$3"
    echo "Copia descifrada y leída íntegramente por pg_restore."
    ;;
  crear)
    [[ $# == 5 ]] || usage
    # Solo staging o un socket local explícito para el ensayo aislado.
    ref=nktcfubkfjodshktbgpc
    unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGDATABASE PGPASSWORD
    case "$2" in
      "db.$ref.supabase.co") [[ "$3" == postgres ]] || usage ;;
      *.pooler.supabase.com)
        [[ "$2" =~ ^[a-z0-9-]+\.pooler\.supabase\.com$ && "$3" == "postgres.$ref" ]] || usage ;;
      /*) [[ -d "$2" ]] || usage ;;
      *) fail "El destino no corresponde a staging ni a un socket local." ;;
    esac
    if [[ "$2" != /* ]]; then
      export PGSSLMODE=verify-full PGSSLROOTCERT="${PGSSLROOTCERT:-system}" PGPORT=5432
    fi
    export PGCONNECT_TIMEOUT=12 PGOPTIONS='-c default_transaction_read_only=on'
    [[ -f "$5" ]] || fail "No se encuentra la identidad de age."
    recipient=$(age-keygen -y "$5")
    mkdir -p "$4"
    out=$(cd "$4" && pwd -P)
    repo=$(cd "$(dirname "$0")/.." && pwd -P)
    case "$out/" in "$repo/"*) fail "Guarda las copias fuera del repositorio.";; esac
    dir=$(mktemp -d "$out/bodas-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
    tmp="$dir/datos.age.partial"
    trap 'rm -f -- "$tmp"' EXIT
    pg_dump --host="$2" --username="$3" --dbname=postgres --format=custom \
      --schema=public --schema=app_private --strict-names --lock-wait-timeout=15s \
      | age -r "$recipient" -o "$tmp"
    verify "$tmp" "$5"
    mv "$tmp" "$dir/datos.dump.age"
    printf '%s\n' "$dir/datos.dump.age"
    ;;
  *) usage ;;
esac
