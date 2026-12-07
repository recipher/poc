# Holidays

Holidays is the first **External App**: a React Router App the Shell frames at `/holidays`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks. For now it's one page with a title.

It was admitted into the platform's `apps` list by one platform change ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)), so `@poc/chrome` type-checks `slug="holidays"`.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`):

```sh
cd external/holidays
npm ci
```

## Checks

Run these from `external/holidays/` before calling work done. The platform's root checks don't cover `external/`.

| Script                 | Runs                                    |
| ---------------------- | --------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`           |
| `npm run lint`         | `eslint .`                              |
| `npm test`             | `vitest run`                            |
| `npm run format`       | `prettier --write .`                    |
| `npm run format:check` | `prettier --check .`                    |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Holidays' own.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code: `app/routes/home.test.tsx` checks the page's title.

## The vendored `@poc/*` packages

Holidays depends on `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui` as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`. All four come from one platform commit, whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`. Its `@source` lines are relative, so Tailwind finds the classes in the vendored `@poc/ui` and `@poc/chrome` under `node_modules/@poc/`, as well as Holidays' own.

### Re-vendoring

```sh
npm run vendor
```

It:

1. runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first;
2. replaces the tarballs in `vendor/` with the new ones;
3. rewrites the four `file:vendor/…` specifiers in `package.json`;
4. runs `npm install`, then `typecheck`, `lint`, `test` and `format:check`.

Commit `vendor/`, `package.json` and `package-lock.json` together. To vendor from another checkout, `POC_PLATFORM=/path/to/poc npm run vendor`.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
