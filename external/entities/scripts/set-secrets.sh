#!/usr/bin/env bash
# Sets Entities' SST secrets from .env, each from its upper-case variable:
# AUTH0_DOMAIN becomes the secret Auth0Domain. Every stage needs
# poc-entities-deploy's (infra/auth.ts); qa and production need the
# entities and entities-writer FGA clients' too (infra/fga.ts). It fails, setting none, if any of them is
# missing or empty.
#
#   npm run secrets:set -- --fallback       every personal stage
#   npm run secrets:set                     your personal stage only
#   npm run secrets:set -- --stage qa       qa, from .env.qa
#
# Its arguments (--stage or --fallback) go on to `sst secret set`. With --stage <stage>, it reads
# .env.<stage> instead of .env, if that exists, so a deployed stage's values
# never mix with the dev tenant's. Values go to sst on stdin, so they don't
# show in the process list.
set -euo pipefail

cd "$(dirname "$0")/.."

stage=""
# Without `--`, npm keeps flags such as --stage for itself
# (`npm run secrets:set --stage qa` passes this script only `qa`), and sst
# would then set every secret to that stray word. So refuse what npm kept,
# and anything else but --stage and --fallback.
usage="Usage: npm run secrets:set [-- --stage <stage> | -- --fallback]"
for kept in "${npm_config_stage:-}" "${npm_config_fallback:-}"; do
  if [[ -n "$kept" ]]; then
    echo "npm kept --stage or --fallback for itself. Put -- before them." >&2
    echo "$usage" >&2
    exit 1
  fi
done
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  case "${args[i]}" in
    --stage)
      stage="${args[i + 1]:-}"
      if [[ -z "$stage" || "$stage" == -* ]]; then
        echo "--stage needs a stage name." >&2
        echo "$usage" >&2
        exit 1
      fi
      i=$((i + 1))
      ;;
    --stage=*) stage="${args[i]#--stage=}" ;;
    --fallback) ;;
    *)
      echo "Unexpected argument: ${args[i]}" >&2
      echo "$usage" >&2
      exit 1
      ;;
  esac
done

# VARIABLE:SecretName
secrets=(
  AUTH0_DOMAIN:Auth0Domain
  AUTH0_CLIENT_ID:Auth0ClientId
  AUTH0_CLIENT_SECRET:Auth0ClientSecret
)
# Only qa and production use Auth0 FGA, asked as Entities' own `entities`
# client and written as its `entities-writer`;
# sst dev asks the local OpenFGA, with no credentials (infra/fga.ts).
if [[ "$stage" == qa || "$stage" == production ]]; then
  secrets+=(
    FGA_ENTITIES_CLIENT_ID:FgaEntitiesClientId
    FGA_ENTITIES_CLIENT_SECRET:FgaEntitiesClientSecret
    FGA_ENTITIES_WRITER_CLIENT_ID:FgaEntitiesWriterClientId
    FGA_ENTITIES_WRITER_CLIENT_SECRET:FgaEntitiesWriterClientSecret
  )
fi

file=.env
if [[ -n "$stage" && -f ".env.$stage" ]]; then
  file=".env.$stage"
fi
if [[ ! -f "$file" ]]; then
  echo "No $file in $(pwd): copy .env.example to it and fill in its values." >&2
  exit 1
fi

# The value of a variable in $file, without one pair of surrounding quotes.
# Empty if it isn't there.
read_value() {
  local variable="$1" line value=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#export }"
    if [[ "$line" == "$variable="* ]]; then
      value="${line#"$variable="}"
    fi
  done <"$file"
  if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
    value="${BASH_REMATCH[1]}"
  fi
  printf '%s' "$value"
}

values=()
missing=()
for secret in "${secrets[@]}"; do
  value="$(read_value "${secret%%:*}")"
  [[ -n "$value" ]] || missing+=("${secret%%:*}")
  values+=("$value")
done

if ((${#missing[@]} > 0)); then
  echo "Missing from $file, so no secrets were set:" >&2
  printf '  %s\n' "${missing[@]}" >&2
  exit 1
fi

for ((i = 0; i < ${#secrets[@]}; i++)); do
  name="${secrets[i]#*:}"
  echo "Setting $name from $file"
  printf '%s' "${values[i]}" | npx sst secret set "$name" "$@"
done
