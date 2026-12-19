# The record pages Apps link to in each other are listed in `@poc/chrome`, beside `apps`

An **App** links to another's record pages: Worker to an Account and to Entities' Legal Entities and Pay groups, Account to Worker's Workers and Entities' Legal Entities, Entities and Time to Worker and Account, the **Inbox** to a Worker or Account and its Changes tab, Access to the records a User owns. Each link, a page's `ShellLink` or the link a **Tool** hands the **Assistant**, is the target App's slug and a path within it. Each App wrote both out itself, so when an App moved a route, the others' links broke and nothing failed. The rule that the owner exports the name (`CODING_STANDARDS.md`) needed a home for these names. Apps don't depend on each other, and External Apps vendor only `@poc/*`, so an App can't export its own.

**`@poc/chrome/record-pages` lists them**, beside `apps`, which already owns every App's slug and which every App and External App reads ([0023](./0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)). Each entry is a function from the record's id, and any search the target page takes (`belongs-to`, `account`), to an `AppPage`, `{ app, to }`, as `ShellLink` takes it, with `app` typed as an `AppSlug`. `pageLink` turns one into its Shell path, the link a Tool gives. Only a page another App links to is listed: a page only its own App links to stays in that App.

**The App that serves a page owns its entry.** A test beside its `routes.ts` checks that each of its entries is answered by the route it means, so moving a route without moving its entry fails that App's checks. An External App keeps its test in its own checks, from the re-vendoring that first brings its entries in.

**The entries aren't part of the Shell–App contract** ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): like `apps`, an External App's copy is as of the commit it vendored. An App that moves a listed page keeps its old path answering, by a redirect, until every External App has re-vendored, as a stale link otherwise lands on that App's Not found page.

## Considered Options

- **Each App exports its own pages**, from its own package: the owner would export them literally. But it makes Apps depend on each other, and an External App would vendor every Platform App it links to, or the platform each External App.
- **A new package of record pages**: the same list, in a package of its own. But it would be one more package to vendor, for a list that is about Apps as `apps` is, and needs its `AppSlug`.
- **The pages in `@poc/frame`**, beside `ShellLink` and `shellPath`: but `@poc/frame` knows no App, and whatever it holds is read as part of the contract.

## Consequences

- An App's links to another type-check against `apps` and follow the owner's moves at the next deploy, an External App's at its next re-vendoring.
- Listing a page, or changing one, is a platform change that the owning App's route test pins.
- Entities and Time still write out the pages they link to, and Entities' entries go unpinned, until each next re-vendors and moves to `@poc/chrome/record-pages`.
