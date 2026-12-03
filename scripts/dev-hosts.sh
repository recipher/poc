#!/bin/sh
# Points the packages' dev hostnames (devUrl in infra/domain.ts) at
# 127.0.0.1 in /etc/hosts, for browsers that don't resolve *.localhost
# themselves, such as Safari. Chrome and Firefox don't need it.
#
#   npm run dev:hosts           adds the entries (asks for your password)
#   npm run dev:hosts -- remove takes them out again
#
# Running it again replaces the entries, so it's safe to repeat.
set -eu

hosts_file=/etc/hosts
marker="# poc dev hostnames"
# Keep in step with the labels in infra/domain.ts.
names="platform.poc.localhost home.poc.localhost worker.poc.localhost account.poc.localhost"

# /etc/hosts without our marker and the line after it.
without_entries() {
  awk -v marker="$marker" '$0 == marker { skip = 1; next } skip { skip = 0; next } { print }' "$hosts_file"
}

updated=$(mktemp)
trap 'rm -f "$updated"' EXIT

case "${1:-add}" in
  add)
    without_entries >"$updated"
    printf '%s\n127.0.0.1 %s\n' "$marker" "$names" >>"$updated"
    ;;
  remove)
    without_entries >"$updated"
    ;;
  *)
    echo "Usage: $0 [add|remove]" >&2
    exit 1
    ;;
esac

sudo cp "$updated" "$hosts_file"
# Clears macOS's DNS cache so browsers see the change.
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder

echo "Updated $hosts_file. Quit and reopen Safari to pick it up."
