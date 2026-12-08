# The check lives in `@poc/fga`, asked live as the request's User, and an External App asks FGA itself

FGA is the only source of what a **User** may see and do ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). It replaces the roles in the Session, `@poc/chrome`'s `canSee` and `canUse`, and Access's `isAdministrator`. So **one server-only package, `@poc/fga`, asks FGA for the Shell and every App. It asks live on every request, as the User the request runs as, and an External App vendors it and asks FGA directly.**

**`@poc/fga` owns everything that asks FGA.** It doesn't depend on any framework, and it holds:

- the `@openfga/sdk` client and its configuration;
- `check`;
- `can(object, relations)`, one BatchCheck that returns named booleans for a page's buttons;
- `visibleApps()`, one BatchCheck of `can_view` on `app:<slug>` for each gated App;
- `listViewable` and its `ListCache` interface ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md));
- the model and its `fga model test` scenarios.

`@poc/fga/server` provides a Kysely implementation of the cache and a migration helper for its table, as `@poc/history` and `@poc/events` do for theirs. Clearing the cache sets `fetched_at` to the epoch, so `<app>_app` needs no `DELETE`. `@poc/fga/testing` is a fake that answers from a table of grants and can be made unavailable. Unit tests never evaluate the model: `fga model test` covers it, and e2e runs real OpenFGA.

**The asker is bound to the request's User.** Each React Router App puts it on the router context as `fgaContext`. Access gets it from `@poc/fga/next.server`, which memoises each request's answers with React's `cache()`. The asker is bound to `getUser`'s email, so every check runs as the Impersonated User while an Impersonation is running. The one exception is starting an Impersonation. It checks `administrator` on `platform:poc` against the Session's own User, through a function `@poc/auth` is given, so `@poc/auth` doesn't depend on FGA.

**The chrome takes the Apps a User sees, not their roles.** The `apps` list marks with `gated` the Apps FGA decides: Worker, Account, Holidays, Access and Service. Home, Inbox and Settings are always shown. The Shell's root, or an Isolated App's root, calls `visibleApps()` and hands the result to the chrome. Inbox's folders and Settings' Notification rows filter on the same list. Every gated App checks `can_view` on its own `app:<slug>` in its root and shows `NotPermitted` when the answer is no. That includes Worker and Account, which were open to everyone before. The Shell keeps answering 404 for such an App.

**Every check is live, with no cache.** The only reuse is a memo for the length of one request. A page view costs about three calls (the sidebar, the App gate and the page's buttons) against a budget of 20 a second on the Free Trial and 500 on Enterprise. A check of App membership takes about 7 ms.

**Stale reads are handled by who asks:**

- For reads (a gate, a record, a page's buttons), a "no" is asked again once with `HIGHER_CONSISTENCY`. A fresh write only ever turns a "no" into a "yes", so an Account Owner sent to the Worker they just added sees it.
- Mutations always ask with `HIGHER_CONSISTENCY`, so a former Owner can't edit within the roughly 20 s that Auth0's reads can lag.
- The sidebar accepts that lag.

**FGA's silence is never a "no".** A timeout (2 s, with one retry) or a throttle throws `FgaUnavailable`. The sidebar then shows only Home, Inbox and Settings, with a retry, and gates and pages show the error boundary. The error is logged with the call, relation and object, but not the email. `NotPermitted` and 404 are kept for a real "no".

**Access's gate is `can_view` on `app:access`.** Managing Administrators needs `can_manage_administrators` on `platform:poc`.

**An External App asks FGA itself.** Holidays vendors `@poc/fga` and uses its own read-only FGA client, with the store and API settings in `/poc/<stage>/platform/fga/…`. Adding those parameters is additive ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). From now on these are part of the contract in `@poc/frame`'s README, so renaming them goes by expand and contract:

- the parameter names;
- the relation and object names an App asks about: `can_view` on `app:<slug>`, and `administrator` on `platform:poc`.

## Considered Options

- **Putting the check in `@poc/auth`**: every App that signs in would then depend on FGA, and "who you are" would be mixed with "what you may do".
- **Putting it in `@poc/chrome`**: chrome ships to the browser, and a check must run on the server.
- **Caching the sidebar's and gates' answers** in the Session, in memory or in a database: Check is cheap enough to ask live. A cache would bring back the staleness [0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md) had to work to clear, and Lambda instances share no memory.
- **Asking every read with `HIGHER_CONSISTENCY`**: that skips Auth0's cache for answers that are almost always right. Retrying only a "no" covers reading your own write.
- **The Shell telling a framed App what it decided**, in a message: a framed App can't trust what the browser sends it, and an Isolated App has no Shell.
- **Evaluating the model in unit tests**: that would duplicate what `fga model test` and e2e already cover.

## Consequences

- Every request to a gated App costs FGA calls, so FGA's availability becomes each App's availability. The fallback sidebar keeps Home, Inbox and Settings usable.
- Holidays needs its own FGA client and credentials on every stage it runs on.
- Inbox and Settings ask FGA even though they aren't in it, because they show only Apps the User sees.
- Retiring `User.roles`, the roles claim and the claim's entry in the contract is a separate step.
