# Sign-out is recorded server-side by `sid`, and the Shell owns it

Each package's Session cookie is stateless (ADR 0004), and Auth0's logout ends only Auth0's own session, so signing out can't reach the other packages' cookies on its own. Instead, signing out writes Auth0's session id (`sid`, the same in every client's ID token) to one shared sign-out record, a DynamoDB table linked to the **Shell** and every **App**. The Shell owns it: on a deployed stage only the Shell may write it, and every App may only read it. Every package's auth middleware checks its cookie's `sid` against the record on every request. On a match, the middleware clears that cookie and treats the request as signed out, so the existing sign-in path takes over. The table holds only ended Sessions, not sessions, and each entry expires after Auth0's absolute session lifetime, which is configured on the tenant from the same value. If the record can't be read, the request fails closed.

Only the Shell starts sign-out. It's reachable from every page, because the Shell surrounds every App, even as a **Bridged Shell**. It's a top-level POST to the Shell's `/auth/logout`, which writes the record, clears the Shell's cookie, and then goes to Auth0's `/oidc/logout`. That returns the User to the Shell's `/`, which means Auth0's sign-in page. The one exception is an **Isolated App**, which runs in dev with no Shell and signs itself out ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)).

The record is written before Auth0's logout, so the sign-out can be abandoned partway, leaving Auth0's session alive with an ended `sid`. Silent sign-in would then keep returning that `sid`. So a callback that receives an ended `sid` sets no cookie and finishes the sign-out instead, by sending the top window to Auth0's `/oidc/logout`. A framed App asks its parent to do this with `poc:sign-out-required` in `@poc/frame`, and a Bridged Shell passes the request up to its Bridge.

## Considered Options

- **Short local sessions with a periodic silent re-check:** this needs no new infrastructure, but a sign-out would take effect only when each package next re-checked.
- **OIDC Back-Channel Logout:** this needs Auth0's Enterprise plan, a server-side store anyway, and an endpoint Auth0 can reach, which rules out `sst dev`. If the plan ever allows it, its endpoint can write into the same record.
- **Behind an API owned by the Shell:** the Apps would no longer reach into a table they share, but every request in every package would wait on an extra hop (an API and a Lambda, with their cold starts), and a new component whose failure fails every request closed. Every package already reaches the record only through `@poc/auth`'s `SignOutRecord`, and only the Shell is granted writes, so an API would add cost without a boundary the code lacks. Worth revisiting if something outside this repo or AWS account must check sign-outs.
- **Accepting an ended `sid` in an ID token issued after the sign-out:** this avoids `poc:sign-out-required`, but an abandoned sign-out would quietly undo itself.

## Consequences

- Any package may have to finish an abandoned sign-out, so every package is given the Shell's client id to build Auth0's logout URL. It isn't a secret.
- Every request costs one DynamoDB read, and the whole product depends on the table being up.
- Each package's link grants only what it does: every App may only read the record (`GetItem`), and the Shell may also write it (`PutItem`). An Isolated App signs itself out with no grant to write: it runs only on a dev server, with the developer's own AWS credentials. So the grants hold only on deployed stages, and a missing one shows up only there; a unit test on each package's actions stands guard.
- The offline e2e suite stands in for the DynamoDB table with its stub sign-in provider, which answers `GetItem` and `PutItem` at `AWS_ENDPOINT_URL_DYNAMODB`, so every package runs the same record code in e2e as on `qa`.
- Open pages learn of the sign-out on their next request. Each package also revalidates when its page becomes visible again (throttled to about once a minute), so an open tab stops showing the User's data as soon as it's looked at.
- Sessions that Auth0 ends by itself (idle timeout or expiry) aren't caught by the record. Each package's Session cookie has a short, absolute lifetime, kept below Auth0's idle timeout, and renews through the usual sign-in path, so a package notices within one cookie lifetime. Renewing also keeps Auth0's idle timer running while the User is active.
- An **External App** reads the record through a table name the platform publishes to SSM, with the same read-only grant ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).
