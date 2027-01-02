# Unmigrated Applications are listed as links that leave the Shell

Some of the product's applications haven't moved into the **Shell** yet, starting with Payroll. A **User** should still reach them from its navigation. So **an Unmigrated Application is listed in the Shell's sidebar as a link that leaves the Shell**, in the same tab, and is otherwise kept out of everything an **App** takes part in.

- **The list is static, in `@poc/chrome`**, beside the Apps, and changes only by a reviewed platform PR and deploy, as [0023](./0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md) chose for Apps. An entry holds only what's the same on every stage: `slug`, `label`, `icon`, whether it's `gated`, and `after`, the slug of the App it follows in the sidebar. It has no address. It isn't in `appSlugs`, so framing, sign-in's `returnTo`s and Navigation requests never consider it.
- **Each stage's address is declared in `infra/`** as an `sst.Linkable` named after the application (`Payroll`) with a `url`, linked to the Shell only. It creates no AWS resource. A stage without an address gives the application no entry: the Shell's server resolves the hrefs as it resolves App URLs, and its loader passes the sidebar only the Unmigrated Applications it has an href for.
- **It sits after the App its `after` names**, among the Apps rather than in a section below them, and where that App would be even if the User can't see it. After its label it shows a marker that it opens outside the platform, with that as its `title`. It's an `<a target="_top">`, so it leaves the Shell and any **Bridge**, and the Back button returns to the Shell. The Shell records leaving as a **Page view** with the application's slug and address.
- **FGA gates it as it gates an App** ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): `app:<slug>` is one of `@poc/fga`'s gated Unmigrated Applications, beside its gated Apps, so it gets their `platform` tuple and `visibleApps()` answers for it, and the sidebar hides it while FGA is unavailable. No App's gate names it, since nothing frames it. Payroll's visibility comes from the Account App's membership through a fixed `account_app` tuple, as Worker's does, so `can_view` means **Administrators** and anyone who owns an **Account**, and nobody maintains its members. The reconcile doesn't treat it as a tuple source.
- **Its slug stays the same before and after it migrates.** Its **Admission** as an **External App** moves its entry into the Apps at the same position under the same slug, and its `Linkable` becomes the External App's, so its FGA tuples and **Trail** history carry over unchanged. Until then no App may take its slug.
- **In Isolation it's inert**, like every other entry that leads nowhere, and gated the same way. **Isolated Apps** and External Apps get no link to its address.
- **The platform promises nothing about signing in or out.** Payroll uses the same Auth0 tenant, so Auth0's SSO signs a User in silently, but signing out of the Shell doesn't sign them out of Payroll. That's a known gap.
- **The Assistant doesn't know about it** and doesn't link to it.

## Considered Options

- **A runtime registry** the application or an admin writes to: adding one needs no deploy, but anyone with access could change the navigation without review. 0023 turned it down for Apps for the same reason.
- **Each stage's address in `@poc/chrome`**, with an `href` per stage: External Apps vendor `@poc/chrome`, so their copies would carry stale addresses, and the stages' domains already live in `infra/`.
- **Showing it inside the Shell**, by framing or proxying it: that's migrating it, which needs the application's own work and its Admission.
- **Opening it in a new tab**: the Shell stays behind, but the Back button no longer returns to it, and the User ends up with a tab per visit.
- **Working links in Isolation**: every Isolated App and External App would need each stage's address for an application it has nothing to do with, only to make a sidebar that's for show work.
- **FGA members written by hand** for `app:payroll`: someone would have to keep them in step with who owns an Account, which the Account App's membership already says.

## Consequences

- Adding another Unmigrated Application touches chrome, infra, the Shell, the e2e and, if it's gated, `@poc/fga`: [Adding an Unmigrated Application](../development/apps.md#adding-an-unmigrated-application) lists each step.
- `VisibleApps`, `isVisible` and `visibleApps()` cover a gated Unmigrated Application's slug as well as the Apps'.
- The fixed tuple incidentally grants `can_create` on `app:payroll`. Nothing asks it.

## Update: Payroll is admitted before it does anything (2027-01-02, #1727)

Payroll, the only Unmigrated Application, is now an **External App** under the same slug, and the list is empty. It was admitted while its page was still empty, rather than once it could replace the old application, so that it's built in place, in the Shell. Until it does, **its page links to the old application**, in the same tab, at the address on that stage, which `external/payroll/infra/` now holds. Following that link isn't a Page view. On a stage without a domain the Shell lists Payroll but has no address to frame, as for any External App.

The code for Unmigrated Applications stays, for the next one. The Trail tells a Page view that left the Shell by its Location being a whole URL, not by its slug, so Payroll's from before its Admission still show as leaving.
