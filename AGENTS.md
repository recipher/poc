# poc

SST v4 monorepo on AWS (`eu-west-2`): three React Router SSR apps sharing one shadcn/ui package. npm workspaces, Node 24.

## Layout

- `packages/core`, `packages/worker`, `packages/account`: React Router framework apps, each deployed by `sst.aws.React` from its own file in `infra/`, which `sst.config.ts` imports.
- `packages/ui` (`@poc/ui`): shared shadcn/ui components, `cn`, and the Tailwind v4 theme in `src/styles/globals.css`. Shipped as TypeScript source: apps compile it through Vite, so it has no build step.

## Checks

Run from the root before calling work done: `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`. Each package also has its own `typecheck`, `lint` and `test` scripts; the root ones run the root files and then every workspace. The pre-commit hook runs lint-staged and `typecheck`.

## Conventions

- Shared UI goes in `packages/ui`; app-specific components go in that app's `app/components`. Import shared pieces as `@poc/ui/components/<name>`, `@poc/ui/lib/utils` and `@poc/ui/globals.css`.
- Add a shadcn component from any app: `npx shadcn add <name> -c packages/core`. The app's `components.json` routes it into `packages/ui`. The style is `radix-vega` (shadcn v4's successor to `new-york`) with the `neutral` palette.
- Apps keep `vitest.config.ts` separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code as `*.test.tsx`.

## Gotchas

- TypeScript is pinned to `~6.0.3` because typescript-eslint supports only `<6.1.0`. Upgrade both together.
- If `shadcn add` fails installing packages with `EALLOWSCRIPTS`, the user's npm config sets `allow-scripts`, which npm rejects for named installs in a project. Add the component's dependencies to `packages/ui/package.json` by hand, run `npm install`, and write the files from `npx shadcn add <name> -c packages/core --dry-run --view`.
- The root `tsconfig.json` covers only `sst.config.ts` and `infra/`, with `verbatimModuleSyntax` off because SST's platform source fails under it. It has no project references: packages typecheck with `noEmit`, which references can't point at.
- Deploying (`npm run dev` runs `sst dev`, `npm run deploy` runs `sst deploy`) creates real AWS resources: leave it to the user.
