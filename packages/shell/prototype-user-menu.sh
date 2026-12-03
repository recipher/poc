#!/usr/bin/env bash
# PROTOTYPE, throwaway: runs the Shell and the three Apps for the User menu
# prototype (recipher/poc#11), wired as the e2e suite wires them: no AWS.
set -euo pipefail
cd "$(dirname "$0")/.."
trap 'kill 0' EXIT
r() { printf '{"url":"http://localhost:%s"}' "$1"; }
(cd shell && SST_RESOURCE_Home=$(r 5174) SST_RESOURCE_Worker=$(r 5175) SST_RESOURCE_Account=$(r 5176) npx react-router dev) &
for app in home worker account; do (cd $app && SHELL_URL=http://localhost:5173 npx react-router dev) & done
sleep 4
echo; echo "Prototype: http://localhost:5173/home?variant=A  (A|B|C|D, or ← → keys)"
wait
