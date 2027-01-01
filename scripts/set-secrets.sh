#!/usr/bin/env bash
# Sets the platform's SST secrets from .env, each from its upper-case variable:
# AUTH0_DOMAIN becomes the secret Auth0Domain. It sets only the secrets the
# stage needs, and fails, setting none, if any of them is missing or empty. On
# qa and production it also sets the NOVU_SES_* group, if any of it is set.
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

# VARIABLE:SecretName, for the stage. No --stage (or --fallback) means
# personal stages.
secrets=(
  AUTH0_DOMAIN:Auth0Domain
  AUTH0_CLIENT_ID:Auth0ClientId
  AUTH0_CLIENT_SECRET:Auth0ClientSecret
)
# Every stage but qa signs in with the dev tenant, whose new Owners get a
# default password (infra/access.ts, sharesDevTenant in infra/auth.ts).
if [[ "$stage" != qa ]]; then
  secrets+=(OWNER_DEFAULT_PASSWORD:OwnerDefaultPassword)
fi
# Only qa and production use Novu Cloud and Auth0 FGA; sst dev uses the local
# Novu and the local OpenFGA (infra/novu.ts, infra/fga.ts).
if [[ "$stage" == qa || "$stage" == production ]]; then
  secrets+=(
    NOVU_SECRET_KEY:NovuSecretKey
    NOVU_APPLICATION_IDENTIFIER:NovuApplicationIdentifier
    FGA_STORE_ID:FgaStoreId
    FGA_DEPLOY_CLIENT_ID:FgaDeployClientId
    FGA_DEPLOY_CLIENT_SECRET:FgaDeployClientSecret
    FGA_WRITER_CLIENT_ID:FgaWriterClientId
    FGA_WRITER_CLIENT_SECRET:FgaWriterClientSecret
    FGA_READER_CLIENT_ID:FgaReaderClientId
    FGA_READER_CLIENT_SECRET:FgaReaderClientSecret
    FGA_INBOX_CLIENT_ID:FgaInboxClientId
    FGA_INBOX_CLIENT_SECRET:FgaInboxClientSecret
  )
fi
# Only qa has the MCP gateway (gatewayUrl in infra/domain.ts).
if [[ "$stage" == qa ]]; then
  secrets+=(
    FGA_GATEWAY_CLIENT_ID:FgaGatewayClientId
    FGA_GATEWAY_CLIENT_SECRET:FgaGatewayClientSecret
  )
fi
# An existing SES identity's sending key and address, for a stage whose email
# is "ses-existing" (infra/novu.ts, ADR 0047). Optional, as a group: set when
# any of them is in the file, and then all of them are needed.
ses_secrets=(
  NOVU_SES_ACCESS_KEY_ID:NovuSesAccessKeyId
  NOVU_SES_SECRET_ACCESS_KEY:NovuSesSecretAccessKey
  NOVU_SES_FROM:NovuSesFrom
)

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

if [[ "$stage" == qa || "$stage" == production ]]; then
  for secret in "${ses_secrets[@]}"; do
    if [[ -n "$(read_value "${secret%%:*}")" ]]; then
      secrets+=("${ses_secrets[@]}")
      break
    fi
  done
fi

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
