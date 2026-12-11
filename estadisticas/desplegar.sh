#!/usr/bin/env bash
set -euo pipefail
umask 077

cd -- "$(dirname -- "$0")"
project_directory="$PWD"
worker_name=mi-estudio-estadisticas
export WRANGLER_SEND_METRICS=false
export WRANGLER_HIDE_BANNER=true

wrangler() {
  if [[ -n "${MI_ESTUDIO_WRANGLER_BIN:-}" ]]; then
    "$MI_ESTUDIO_WRANGLER_BIN" "$@"
  else
    npx --yes wrangler@4.173.1 "$@"
  fi
}

admin_code="${MI_ESTUDIO_ADMIN_CODE:-}"
unset MI_ESTUDIO_ADMIN_CODE
if [[ -z "$admin_code" && -t 0 ]]; then
  read -rsp 'Código del administrador: ' admin_code
  printf '\n'
fi
if (( ${#admin_code} < 12 || ${#admin_code} > 128 )); then
  printf '%s\n' 'Configura un código de administrador de 12 a 128 caracteres.' >&2
  exit 1
fi

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
config="$staging/wrangler.toml"
secret_file="$staging/worker-secrets.json"

find_database() {
  wrangler d1 list --json | jq -r --arg name "$worker_name" '.[] | select(.name == $name) | .uuid'
}

database_id=$(find_database)
if [[ -z "$database_id" ]]; then
  wrangler d1 create "$worker_name" --location weur
  database_id=$(find_database)
fi
if [[ ! "$database_id" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]]; then
  printf '%s\n' 'No se encontró un identificador de base de datos válido y único.' >&2
  exit 1
fi

python3 - "$project_directory" "$config" "$database_id" <<'PY'
import json
from pathlib import Path
import sys

project = Path(sys.argv[1])
source = (project / "wrangler.toml").read_text(encoding="utf-8")
source = source.replace('main = "worker.mjs"', 'main = ' + json.dumps(str(project / "worker.mjs")))
source = source.replace("REEMPLAZAR_POR_EL_ID_D1", sys.argv[3])
Path(sys.argv[2]).write_text(source, encoding="utf-8")
PY

wrangler d1 execute "$worker_name" --remote --file="$project_directory/schema.sql" --config "$config"

# An initial version makes the secret inventory available on a brand new Worker.
# Deploying without a secrets file preserves secrets on Workers already in use.
wrangler deploy --config "$config"
wrangler secret list --format json --config "$config" > "$staging/existing-secrets.json"
MI_ESTUDIO_ADMIN_CODE="$admin_code" python3 - "$staging/existing-secrets.json" "$secret_file" <<'PY'
import json
import os
from pathlib import Path
import secrets
import sys

existing = {entry["name"] for entry in json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))}
values = {"ADMIN_PASSWORD": os.environ["MI_ESTUDIO_ADMIN_CODE"]}
for key in ("ADMIN_SESSION_SECRET", "VISITOR_SECRET"):
    if key not in existing:
        values[key] = secrets.token_urlsafe(48)
Path(sys.argv[2]).write_text(json.dumps(values), encoding="utf-8")
PY
unset admin_code
wrangler deploy --config "$config" --secrets-file "$secret_file" | tee "$staging/deployment.txt"

worker_url=$(sed -nE 's#^[[:space:]]*(https://mi-estudio-estadisticas\.[a-z0-9-]+\.workers\.dev)/?[[:space:]]*$#\1#p' "$staging/deployment.txt" | head -n 1)
if [[ -z "$worker_url" ]]; then
  printf '%s\n' 'La salida de Cloudflare no contiene la dirección pública del Worker.' >&2
  exit 1
fi

curl -fsS --retry 4 --retry-all-errors --max-time 15 "$worker_url/admin/login" -o "$staging/login.html"
grep -q 'name="code" type="password"' "$staging/login.html"
curl -fsS --retry 4 --retry-all-errors --max-time 15 -H 'Origin: https://kamaleon69.github.io' "$worker_url/support" -o "$staging/support.json"
jq -e 'type == "object"' "$staging/support.json" >/dev/null
printf '\nWorker verificado: %s\n' "$worker_url"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf '## Worker de administración verificado\n\n%s\n\nCopia esta URL para conectarlo a Mi Estudio.\n' "$worker_url" >> "$GITHUB_STEP_SUMMARY"
fi
