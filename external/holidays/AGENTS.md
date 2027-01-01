# Holidays

An External App: its own SST app, lockfile, Aurora cluster and checks, framed by the live Shell and built on `@poc/*` snapshots vendored from the platform. This file adds to the root `AGENTS.md` and, where they differ, overrides it.

- **Vocabulary**: `../../docs/glossary/holidays.md`, then the others `../../GLOSSARY-MAP.md` lists.
- **Before changing anything here**: read `README.md`, ADR 0024 and the ADRs in `../../docs/adr/` with `external-app` in their names. The README also covers running locally, Isolation, the database, `qa` and the e2e suite.

## Checks

Run from `external/holidays/` before calling work done: `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`; CI's `holidays` job runs them. Run the e2e suite on demand with `npm run e2e`. `npm test` and `npm run e2e` need Docker running. The root's checks and `knip` don't reach this directory.

## Conventions

- Shared UI, the navigation and header, and every other `@poc/*` piece come from `vendor/`. To change one, change it in the platform's `packages/`, commit there, then run `npm run vendor` here. `vendor/` changes only through `npm run vendor`. When to, and which checks it needs: `../../docs/external-apps.md`, Re-vendoring.

## Gotchas

- `dev`, `deploy`, `deploy:qa`, `secrets:set`, `announce` and `purge` (which deletes History, [ADR 0030](../../docs/adr/0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)) reach real AWS resources: leave them to the user. Run locally with `npm run dev:isolated`.
