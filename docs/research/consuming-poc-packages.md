# How the External App consumes the unpublished `@poc/*` packages

Research for [#227](https://github.com/recipher/poc/issues/227), part of map [#226](https://github.com/recipher/poc/issues/226). Investigation only: this branch is never merged.

**Question.** How should `external/holidays/`, with its own `package.json` and lockfile outside the npm workspaces, depend on `@poc/auth`, `@poc/frame`, `@poc/chrome` and `@poc/ui` while they're unpublished, so that switching to the artifact repo later changes only version specifiers?

## Recommendation

**Commit `npm pack` tarballs into `external/holidays/vendor/`, and depend on them with `file:vendor/poc-<name>-<version>.tgz` specifiers, for all four packages.** Ship them as raw `.ts`, with no build step. Holidays' Vite and React Router setup inlines them unchanged. The packages need three small changes first:

1. A real version per snapshot.
2. A `files` list.
3. A way for an App outside the registry to use `@poc/chrome`'s Isolation layout. This one belongs to #230.

`@poc/auth` needs no change for its SST links (see [SST links](#sst-resource-links)).

- **Pinned** then means pinned to one tarball. The lockfile records its path and `integrity` hash, so Holidays runs exactly the platform source it was packed from until someone re-packs.
- **Upgrading** means packing again from a platform commit, replacing the files in `vendor/`, running `npm install`, then running Holidays' own checks and committing.
- **Switching to the artifact repo** turns each `file:vendor/…tgz` into a semver range, such as `"0.1.0"`, and adds one `@poc:registry=…` line to Holidays' `.npmrc`. Nothing else changes. Strictly, the `.npmrc` line goes beyond "only version specifiers", but no option avoids it: a scope only leaves npmjs.org once a registry is set for it ([npm scope docs](https://docs.npmjs.com/cli/v11/using-npm/scope)).

## What was verified, and how

I checked everything below against this repo at `891b6ed`, with npm 11.19.1, Node 24.22.1, Vite 8.4.1, Tailwind 4.3.5 and TypeScript 6.0.x, in a scratch project outside the workspaces. The scratch project was deleted afterwards. Where a claim comes from reasoning rather than a run, it says so.

| #   | Experiment                                                                                                                                                  | Result                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | `npm pack -w @poc/<name>` for each of the four                                                                                                              | Works despite `"private": true`, which blocks only `publish` ([npm package.json docs](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#private)). Tarball sizes: `auth` 43 kB, `frame` 35 kB, `chrome` 28 kB, `ui` 270 kB. With no `files` field, each tarball also ships the tests, `tsconfig.json`, `vitest.config.ts` and `sst-env.d.ts`.                                                                                             |
| E2  | All four as `file:…tgz`, plus react, react-dom and react-router                                                                                             | Installs 348 packages. Each tarball's internal `"@poc/frame": "*"` (and `"@poc/ui": "*"`) is met by the top-level tarball: there's no nested copy and no registry lookup. The lockfile records `resolved: file:…tgz` and an `integrity` hash.                                                                                                                                                                                                       |
| E3  | `@poc/auth` alone as `file:…tgz`                                                                                                                            | Fails with `E404 … GET https://registry.npmjs.org/@poc%2fframe`. Every transitive `@poc/*` must be a direct dependency too. Otherwise npm looks for it on the public registry, which is also a dependency-confusion risk while `@poc` is unclaimed there.                                                                                                                                                                                           |
| E4  | All four as `file:../../packages/<name>` (directories)                                                                                                      | npm makes symlinks into the platform checkout and installs **none of their dependencies**: 10 packages, against E2's 348 ("Packages linked by local path will not have their own dependencies installed", [npm docs](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#local-paths)). The lockfile has `link: true` and no integrity hash.                                                                                                |
| E5  | E4 with `--install-links`                                                                                                                                   | Copies instead of linking, and installs the dependencies ([`install-links`](https://docs.npmjs.com/cli/v11/using-npm/config#install-links): "file: protocol dependencies will be packed and installed as regular dependencies"). The lockfile has no `integrity`, and the copy is whatever the platform working tree held at install time.                                                                                                          |
| E6  | `node -e 'import("@poc/frame/shell")'` from the E2 install                                                                                                  | `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`. Node won't run `.ts` under `node_modules`, and doesn't support `.tsx` at all ([Node TypeScript docs](https://nodejs.org/api/typescript.html)). Nothing may load them except through Vite.                                                                                                                                                                                                            |
| E7  | Vite `ssrLoadModule("@poc/frame/isolation.server")` and `("@poc/ui/components/button")` from the E2 install, with and without `ssr.noExternal: [/^@poc\//]` | Both load either way, and `import.meta.env.DEV` is replaced (`currentRuntime().dev === true`). Vite's docs say dependencies are externalised by default ([SSR externals](https://vite.dev/guide/ssr#ssr-externals)). In practice it inlined these `.ts`/`.tsx` entries anyway, since Node couldn't load them. Holidays should still set `ssr.noExternal: [/^@poc\//]` explicitly rather than rely on that.                                          |
| E8  | `vite build --ssr` of an entry re-exporting both                                                                                                            | The `@poc` source is bundled into the output, and its JavaScript dependencies (`class-variance-authority`, `radix-ui`, `react`) stay as external imports, resolved from Holidays' own `node_modules`.                                                                                                                                                                                                                                               |
| E9  | `@tailwindcss/vite` building a stylesheet that is just `@import "@poc/ui/globals.css";`                                                                     | Classes found only in `@poc/chrome` (`w-96`, from `notification-bell.tsx`) and in `@poc/ui` (`bg-sidebar`) are generated. `globals.css`'s `@source "../../../chrome/src/**/*.{ts,tsx}"` resolves relative to the stylesheet ([Tailwind docs](https://tailwindcss.com/docs/detecting-classes-in-source-files#explicitly-registering-sources)), and from `node_modules/@poc/ui/src/styles/` that lands on the sibling `node_modules/@poc/chrome/src`. |
| E10 | `tsc` over `app/root.tsx` importing `@poc/auth/react-router.server` and `@poc/chrome/components/isolated-layout`, with `tsconfig.base.json`'s options       | The `@poc` source itself type-checks cleanly. `<ChromeInIsolation slug="holidays">` fails with `TS2322: '"holidays"' is not assignable to '"home" \| "worker" \| …'`.                                                                                                                                                                                                                                                                               |
| E11 | E10 plus `--exactOptionalPropertyTypes --noPropertyAccessFromIndexSignature`                                                                                | 34 errors inside `node_modules/@poc/*/src`. Holidays' `tsc` type-checks the raw source it imports, because `skipLibCheck` skips only `.d.ts` files, so Holidays' compiler options must be no stricter than the platform's.                                                                                                                                                                                                                          |

## The four options

### `file:` directory deps (`file:../../packages/auth`)

- **Doesn't fit.** By default npm symlinks into the platform checkout and installs none of the packages' dependencies (E4). They then resolve from the platform's root `node_modules`. Holidays' lockfile pins none of them, and Holidays only builds where the platform has been installed alongside it.
- By reasoning, not tested: Vite resolves symlinks to real paths by default, so `@poc/ui`'s `react` import would come from the platform's `node_modules`, giving a second React next to Holidays' own. That needs `resolve.dedupe` to fix.
- `--install-links` (E5) fixes the dependencies but pins nothing. The copy is whatever the working tree held, with no integrity hash, so this isn't "pinned".
- This is how another team in another repo couldn't work at all. It contradicts the map's "as another team would".

### `npm pack` tarballs, committed (`file:vendor/poc-auth-0.1.0-<sha>.tgz`) — recommended

- Tarballs install exactly as a registry package would: real copies, their own dependencies installed from Holidays' lockfile, peers deduplicated at the top level, and an integrity hash per tarball (E2). That's the same shape the artifact repo will give, so switching changes only the specifier.
- Holidays' own `npm ci` needs nothing from the platform checkout, so it behaves like another team's repo.
- About 380 kB of binaries in git per snapshot. That's acceptable for a proof of concept, and it disappears with the artifact repo.
- All four must be listed directly (E3). Even if Holidays only imports `chrome` and `auth`, `frame` and `ui` still have to be in its dependencies.

### A local registry (Verdaccio)

- Verdaccio is a "lightweight private npm proxy registry" ([Verdaccio docs](https://www.verdaccio.org/docs/what-is-verdaccio)). It's the closest to the artifact repo: specifiers would be semver ranges from day one, and the later switch would change only the `.npmrc` URL.
- **Doesn't fit now.**
  - Publishing to it means removing `"private": true`, which also lifts the guard against an accidental `npm publish` to npmjs.org. The alternative is `publishConfig.registry` on each package ([npm docs](https://docs.npmjs.com/cli/v11/configuring-npm/package-json#publishconfig)).
  - The registry has to be running and reachable for every `npm ci`, on every laptop and wherever `qa` deploys from. That's new infrastructure, with no owner, for a gap the artifact repo will close. Publishing to the artifact repo is out of scope for #226.

### A build step in the packages (compile to JS and `.d.ts`)

- **Not needed, and it wouldn't remove the need for Vite.** Holidays is a Vite React Router App, which inlines raw `.ts` (E7, E8).
  - A build wouldn't free the packages from Vite: `@poc/frame/isolation.server` reads `import.meta.env.DEV`, which only Vite defines.
  - It would add an emit step and `exports` conditions to four packages that the platform's own Apps consume as source. It would also move `@poc/ui`'s `@source` paths to the build output.
- It would remove E11's constraint: `.d.ts` files fall under `skipLibCheck`. Leave this to the ticket that publishes to the artifact repo, which is the point at which another team's tsconfig is no longer ours to keep in step.

## What each package must change

Do these in the platform before Holidays packs anything.

**All four**

- **A version that names the snapshot.** Today every package is `0.0.0`, so every tarball is `poc-<name>-0.0.0.tgz`. Nothing in Holidays' `package.json` would show which platform commit it runs, and a re-pack replaces a file of the same name. Pack with a prerelease that carries the commit, such as `0.1.0-<shortsha>`. One way to do that is a root script that sets the version, runs `npm pack -w`, and restores the version, without committing the bump. The exact mechanism is for the implementation ticket.
- **Inter-package ranges.** `"@poc/frame": "*"` inside `auth` and `chrome`, and `"@poc/ui": "*"` inside `chrome`, accept any version. With tarballs that's harmless, since the one top-level copy wins (E2). Under a registry, `*` lets `chrome` pair with any `frame`. The pack script should write the exact snapshot version into the packed `package.json`, which would come for free if the packages shared one version.
- **A `files` list**, such as `["src", "!src/**/*.test.*", "README.md"]`. This keeps tests, `vitest.config.ts`, `tsconfig.json` and the `sst-env.d.ts` stub out of the tarball (E1). The stub references `../../sst-env.d.ts`, which doesn't exist outside the monorepo.
- Keep `"private": true`. `npm pack` ignores it (E1).

**`@poc/auth`: no change needed for links.** The library never reads `Resource`: "What a package's root passes in. The library never reads links itself." ([`core/auth.ts`](../../packages/auth/src/core/auth.ts) `AuthOptions`). Each App's `app/lib/auth.server.ts` reads its own links (`"HomeAuth" in Resource ? Resource.HomeAuth : undefined`) and passes them to `appAuth(name, …)`, whose `name` is a plain `string`. Holidays can therefore name its links whatever its own `sst.config.ts` declares, and pass them in. Only the shapes are fixed:

- `auth0`: `{ domain, shellClientId }`
- `client`: `{ clientId, clientSecret, cookieSecret }`
- `signOutRecord`: `{ name }`, the DynamoDB table's name. Linking it also grants the IAM access, so Holidays' function needs read and write on the platform's table.
- `impersonationRecord`: optional, `{ name }`
- `impersonationLookup`: optional, `{ domain, clientId, clientSecret }`

`impersonationOptions(runtime, Resource)` looks for `ImpersonationRecord` and `ImpersonationLookup` by those names. Holidays can either use the same names or pass the two options directly. How Holidays' SST app gets the platform's values (`sst.aws.Dynamo.get("SignOutRecord", tableName)`, `sst.Linkable` over looked-up values, or SSM) is #228's question. `Dynamo.get` is documented for "shar[ing] a table across stages" ([SST Dynamo docs](https://sst.dev/docs/component/aws/dynamo/)), not across apps.

**`@poc/frame`: none.** `FrameOptions.slug` and `appSlugs` are plain strings passed in. `isolation.server`'s `import.meta.env.DEV` needs Vite, which Holidays has.

**`@poc/chrome`: the registry is compiled in.** `apps` is a static `as const`, and `IsolatedLayout`'s and `ChromeInIsolation`'s `slug` prop is typed `AppSlug`, so Holidays can't draw its Isolation chrome until `"holidays"` is in the snapshot it packed (E10). Even once it is, a pinned `@poc/chrome` freezes that snapshot's App list into Holidays: its Isolation sidebar, and the `appSlugs` its Bridge accepts Navigation requests for. That's #230's decision. Packaging just inherits whatever #230 decides, for example widening `slug` to `string`, or taking the App's own entry as a prop.

**`@poc/ui`: none, as long as the layout holds.** `globals.css` finds `@poc/chrome` through a relative `@source "../../../chrome/src/**/*.{ts,tsx}"`. That works only while `@poc/ui` and `@poc/chrome` are installed as siblings under `node_modules/@poc/`, which npm's hoisting gives when both are top-level dependencies (E9). Holidays' own `app/app.css` would do `@import "tailwindcss"` and `@import "@poc/ui/globals.css"`, and auto-detection covers its own files. A future layout that nests `chrome` would break this silently, with classes simply missing, so a publishing ticket might prefer the consuming App to add `@source "../node_modules/@poc/chrome/src"` itself.

## What Holidays must configure

- `package.json`: all four `@poc/*` as `file:vendor/…tgz`. Also as direct dependencies: the peers `react`, `react-dom` and `react-router` (`next` is optional and not needed), and `@react-router/dev`, `vite`, `tailwindcss` and `@tailwindcss/vite` as the platform's Apps have them.
- `vite.config.ts`: `ssr: { noExternal: [/^@poc\//] }`, to be explicit (E7).
- `tsconfig.json`: `types: ["node", "vite/client"]` (`@poc/frame` reads `import.meta.env`), `moduleResolution: "bundler"`, and no strictness flags beyond `tsconfig.base.json`'s (E11). The pinned `typescript ~6.0.3` should match the platform's, because a newer compiler may report errors in the vendored source that the platform hasn't seen.
- `eslint`, `prettier` and `vitest` should ignore `vendor/`. No lint or test tool should reach into `node_modules/@poc`.

## What "pinned" means for upgrades

- Holidays runs the platform source frozen at the commit it packed. The tarball name says which commit, and the lockfile's `integrity` proves the bytes. A platform change reaches Holidays only when someone re-packs.
- An upgrade is an ordinary Holidays commit: new tarballs in `vendor/`, changed specifiers in `package.json`, and a regenerated lockfile. Holidays' own typecheck, lint and tests are the gate. Old tarballs are deleted in the same commit.
- Nothing stops Holidays' pinned `@poc/frame` and `@poc/auth` drifting from the live Shell's, for example in message types, cookie and route paths, or the roles claim's name (repeated in `core/user`). ADR 0009's contract isn't versioned. That's the map's open "compatibility" item, and packaging can't solve it. The most it can do is make the snapshot version visible, for example in a `data-` attribute on Holidays' root, so drift can be spotted.

## Open questions for the decision tickets

1. **The registry in `@poc/chrome` (#230).** Should `IsolatedLayout`'s `slug` stay `AppSlug`? If it does, every External App must wait for a platform release that names it, and then re-pack. What does a pinned `apps` mean for Holidays' Bridge's `appSlugs`?
2. **Snapshot versioning.** Who packs, and from which ref: `main` only, or any branch? What's the version scheme (`0.1.0-<sha>`, or one shared version across the four)? Is the pack script a root `npm run pack:external`? Should the four always move together? Recommended: yes, packed from one commit.
3. **A compatibility window.** How far behind the live Shell may Holidays' snapshot be, and does anything check it, such as a test in the platform that the Shell still accepts the previous snapshot's messages? This feeds the map's compatibility item and possibly a later ADR.
4. **Strictness coupling (E11).** Is it acceptable that Holidays' tsconfig and TypeScript version must stay in step with the platform's until a build step ships `.d.ts`? If not, the build step comes forward from the publishing ticket.
5. **Links' names (#228).** Should Holidays mirror the platform's link names (`Auth0`, `SignOutRecord`, `HolidaysAuth`, and Impersonation's two) for symmetry with the platform's Apps? `@poc/auth` doesn't require it, but `impersonationOptions` looks for its two links by name.
6. **The `@poc` scope on npmjs.org.** It is unclaimed (`npm view @poc/frame` gives 404). Should the org claim it, or should the artifact repo's scope be different, to close the dependency-confusion gap that E3 shows? Renaming the scope would change more than version specifiers.

## Sources

- npm, `package.json` (local paths, `overrides`, `private`, `files`, `publishConfig`): https://docs.npmjs.com/cli/v11/configuring-npm/package-json
- npm, config `install-links`: https://docs.npmjs.com/cli/v11/using-npm/config#install-links
- npm, scopes and registries: https://docs.npmjs.com/cli/v11/using-npm/scope
- Node.js, TypeScript and `node_modules`: https://nodejs.org/api/typescript.html
- Vite, SSR externals: https://vite.dev/guide/ssr#ssr-externals and https://vite.dev/config/ssr-options
- Tailwind CSS v4, detecting classes and `@source`: https://tailwindcss.com/docs/detecting-classes-in-source-files
- SST, linking and `Linkable`: https://sst.dev/docs/linking/; `Dynamo.get`: https://sst.dev/docs/component/aws/dynamo/
- Verdaccio: https://www.verdaccio.org/docs/what-is-verdaccio
- This repo: `packages/{auth,frame,chrome,ui}/package.json` and READMEs, `packages/auth/src/core/auth.ts`, `packages/frame/src/isolation.server.ts`, `packages/chrome/src/apps.ts`, `packages/chrome/src/components/isolated-layout.tsx`, `packages/ui/src/styles/globals.css`, `packages/home/app/lib/auth.server.ts`, `infra/auth.ts`.
