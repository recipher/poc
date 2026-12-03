#!/usr/bin/env bash
# PROTOTYPE: runs the silent sign-in spike with the values setup-wizard.sh saved.
#   run.sh custom     qa tenant through the custom domain (the main question)
#   run.sh control    qa tenant on its *.auth0.com domain
#   run.sh localhost  dev tenant on localhost:5173/5174
set -euo pipefail
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
set -a; source "$dir/.env"; set +a
tls() { export SHELL_ORIGIN=https://spike-shell.qa.testglobal.net:8443 APP_ORIGIN=https://spike-app.qa.testglobal.net:8443 \
  TLS_CERT="$dir/spike.pem" TLS_KEY="$dir/spike-key.pem" AUTH0_CLIENT_ID="$QA_AUTH0_CLIENT_ID"; }
case "${1:-}" in
  custom)    tls; export AUTH0_DOMAIN="$QA_AUTH0_CUSTOM_DOMAIN" ;;
  control)   tls; export AUTH0_DOMAIN="$QA_AUTH0_CANONICAL_DOMAIN" ;;
  localhost) export AUTH0_DOMAIN="$DEV_AUTH0_DOMAIN" AUTH0_CLIENT_ID="$DEV_AUTH0_CLIENT_ID" \
               SHELL_ORIGIN=http://localhost:5173 APP_ORIGIN=http://localhost:5174 ;;
  *) echo "usage: $0 custom|control|localhost" >&2; exit 1 ;;
esac
exec node "$dir/server.mjs"
