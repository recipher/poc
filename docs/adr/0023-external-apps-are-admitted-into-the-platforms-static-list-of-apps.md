# External Apps are admitted into the platform's static list of Apps

An **External App** deploys from its own SST app ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), but the **Shell** still learns about it from the same static list as every **Platform App**: the `apps` const in `@poc/chrome` (slug, label, icon, placement, role). **Admission** is one platform change: it adds the External App's entry to that list, and in `infra/` an `sst.Linkable` named after it whose `url` is computed from the stage's domain (`infra/domain.ts`), linked to the Shell so `appUrl` reads it as it reads a Platform App's. One platform deploy ships it. After that, the External App deploys on its own. The list feeds framing (`frame-src`, `frame-ancestors`), sign-in's `returnTo`s and the Navigation request checks, so the platform reviews every change to it. Nothing in the list marks an App as External: only the infra differs.

## Considered Options

- **A runtime registry an External App writes itself into on deploy** (SSM or a JSON document the Shell reads): no platform deploy at Admission, but an External App could change the sidebar and the framing allow-list without review. Icons would become names or URLs, and every App would fetch the list. It is also the runtime lookup [0003](./0003-framing-is-allow-listed-and-fails-closed.md) turned down.
- **The Shell alone holds the list and sends it to each App over the frame protocol**: an **Isolated App** has no Shell to send it ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)).
- **Widen `AppSlug` to `string`** so an External App could vendor a snapshot that predates its Admission: loses the check on a misspelled slug in every App.

## Consequences

- **Admission comes first.** The External App vendors `@poc/chrome` from a commit that already lists it, so its own slug type-checks.
- **An External App's list is pinned.** It is the list as of the platform commit it vendored. Its Isolation sidebar shows the Apps of then, and its **Bridge** drops a Navigation request to an App admitted since. Each gap fails closed. When framed, the Shell draws the navigation from its own, current list. Re-vendoring catches up.
- An application not yet in the Shell (an **Unmigrated Application**) is listed in the same static list, as a link that leaves the Shell ([0041](./0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)).
