# The Shell–App contract changes by expand and contract, guarded by a deploy-time floor

An **External App** vendors `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui` from one platform commit. The **Shell** it's framed by runs whatever the platform deployed last. A **Platform App** already lives with some skew, since a page loaded before a deploy talks to the Shell deployed after it (the `navigate` flag on `poc:report-location` exists for "a Shell from before them"). An External App stretches that skew from minutes to as long as it goes without re-vendoring. So the contract is written down, and it changes under one rule.

**What the contract is.** It covers only what a stale App and the live platform must still agree on. `@poc/frame`'s README lists it in full:

- the messages in both directions, the **Bridge**'s included;
- the URLs each side builds into the other: the App's `/auth/login?returnTo=` and `/auth/*`, the Bridge on a top-level load, and the **Shell URL**;
- the roles claim's name (_superseded by [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) and [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md): an App asks FGA itself, and the claim left the contract when the floor reached 2_), `sid` on every Session, the items of the sign-out and Impersonation records (the Shell writes them and the App reads them), and the lifetimes;
- the `/poc/<stage>/platform/…` parameter names and what `platformLinks()` returns.

Everything else may drift, so the App looks one vendoring behind: `@poc/ui`'s tokens and components, `@poc/chrome`'s Isolation chrome, and the `apps` list ([0023](./0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)).

**How it changes.** The default is additive. Readers ignore message types and fields they don't know. When the Shell gains behaviour that an App relies on, the Shell announces it with a capability flag, as `navigate` does, and an App that sees no flag falls back. A breaking change (a rename, a removal or a narrower shape) goes by expand and contract, as migrations do ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). The expand step serves both shapes, and the Shell writes records in both. The contract step drops the old shape. The rule is the same for Platform Apps.

**What guards it.** There are two integers, and both start at 1:

- **The Contract level** is `contract`, exported by `@poc/frame`. The expand step raises it.
- **The Contract floor** is published by the platform at `/poc/<stage>/platform/contract`. The contract step raises it.

Additive changes and capability flags move neither. Both checks run at deploy (including `sst dev`), never in the browser:

- **An External App learns it must re-vendor** at its next deploy. `platformLinks()` reads the floor, and when the vendored level is below it, fails the deploy with "re-vendor `@poc/*`".
- **The platform learns when it may contract.** `platformLinks()` also writes the External App's vendored level to `/poc/<stage>/apps/<slug>/contract`, a parameter the External App's stage owns. The platform's deploy refuses to raise the floor above any level published on that stage. A missing parameter means that App isn't deployed there, so it adds no constraint.

So the order is forced: expand, then each External App re-vendors and deploys, then contract.

## Considered Options

- **No version, only the discipline**: the platform team would track by hand which External Apps are behind before contracting. That's cheap, but forgetting one breaks it in its Users' browsers.
- **A version in the messages, checked at runtime** (the Shell refuses to frame an App that's too old): this adds a failure path in the browser for what capability flags already handle when the change is additive, and it still says nothing about the records or the SSM names.
- **A checklist in the contract PR in place of the published levels**: simpler, but it's the same hand-tracking.

## Consequences

- A forgotten External App blocks the platform's contract deploy instead of breaking for Users.
- An External App's already-deployed site keeps running until its next deploy, and the floor can't pass it until then.
- Platform Apps share the platform's commit, so they never fall below the floor and need no check.
- Removing an External App's stage deletes its published level, which lifts its constraint on that stage.
