# poc

SST v4 monorepo on AWS (`eu-west-2`): four React Router SSR apps (Core, the shell, and three sub-apps it frames), plus shared packages for UI and framing and a Playwright suite. npm workspaces, Node 24.

## Layout

- `packages/core`, `packages/home`, `packages/worker`, `packages/account`: React Router framework apps, each deployed by `sst.aws.React` from its own file in `infra/`, which `sst.config.ts` imports.
- Each app is served at the root of its own origin. Core is the shell: `/<app>/*` frames that sub-app's origin in an iframe, using the registry in `packages/core/app/lib/apps.ts`. On the `qa` stage the apps get `poc-<name>.qa.testglobal.net` (core is `poc-platform`), from `infra/domain.ts`; other stages use their CloudFront URLs. In dev, ports are fixed (core 5173, home 5174, worker 5175, account 5176) to match each app's `dev.url`.
- `packages/frame` (`@poc/frame`): how the shell (Core) and its framed apps talk. A sub-app's root wires it in with `frameMiddleware` and `frameLoader` (`app.server`), `<BridgeFallback>` in its `<head>`, and `useShellReport()` in its component and error boundary (`app`). The app reports its location to core, which mirrors it in its own URL and title (`receive`). Every app also has a URL of its own: loaded at the top level (`Sec-Fetch-Dest: document`), the middleware answers with a **bridge** page that frames core at `/<app>/...?_shell=bridge`, and core relays the app's location up to the bridge's address bar. A bridged core links to other apps' own URLs with `target="_top"` (`shell`). Each app can be framed only by core and its own bridge, and core only by the apps (CSP `frame-ancestors`, built by `csp`). Apps learn core's origin from `PLATFORM_URL`, which `infra/domain.ts` works out up front because core links the apps and they can't link it back. Stages without a domain don't set it, so there the apps refuse all framing and core can't show them. Each sub-app has a catch-all `*` route that throws a 404, so the middleware and root loader run for every path. TypeScript source like `@poc/ui`.
- `packages/e2e` (`@poc/e2e`): Playwright suite for the framing across all four apps, as `tests/*.spec.ts`. It has no `test` script, so `npm test` skips it.
- `packages/ui` (`@poc/ui`): shared shadcn/ui components, `cn`, and the Tailwind v4 theme in `src/styles/globals.css`. Shipped as TypeScript source: apps compile it through Vite, so it has no build step.

## Checks

Run from the root before calling work done: `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`. Each package also has its own `typecheck`, `lint` and `test` scripts; the root ones run the root files and then every workspace. The pre-commit hook runs lint-staged and `typecheck`.

Run the e2e suite on demand with `npm run e2e` (first time: `npx playwright install chromium`). It reuses the dev servers if `npm run dev` is up; otherwise it starts all four itself, standing in for SST's links with `SST_RESOURCE_*` and `PLATFORM_URL`, so it needs no AWS.

## Conventions

- Shared UI goes in `packages/ui`; app-specific components go in that app's `app/components`. Import shared pieces as `@poc/ui/components/<name>`, `@poc/ui/lib/utils` and `@poc/ui/globals.css`.
- Add a shadcn component from any app: `npx shadcn add <name> -c packages/core`. The app's `components.json` routes it into `packages/ui`. The style is `radix-vega` (shadcn v4's successor to `new-york`) with the `neutral` palette.
- Apps keep `vitest.config.ts` separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code as `*.test.tsx`.

## Gotchas

- TypeScript is pinned to `~6.0.3` because typescript-eslint supports only `<6.1.0`. Upgrade both together.
- The root `tsconfig.json` covers only `sst.config.ts` and `infra/`, with `verbatimModuleSyntax` off because SST's platform source fails under it. It has no project references: packages typecheck with `noEmit`, which references can't point at.
- Deploying (`npm run dev` runs `sst dev`, `npm run deploy` runs `sst deploy`) creates real AWS resources: leave it to the user.
