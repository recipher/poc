# Home proves the User to an App it reads from with a signing key of its own

**Home** shows each **User** what other **Apps** know. Most of it comes from **Copies** in Home's own database, but some is worked out only by the App that owns it, so Home's server asks **Time**'s, **Entities**' and **Files**' servers, for the signed-in User. No browser makes that call, so the App has to learn the User another way. The **Shell** already has one: a signed assertion that carries its Auth0 ID token ([0091](./0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)).

So Home sends a credential of the same kind, signed with a key pair of its own. **Auth0 still names the User and Home only addresses the call**: the assertion says nothing about the User, and the App takes them from the ID token alone.

- **The assertion** is the Shell's but for its issuer, `home`: ECDSA P-256, good for one minute, addressed to one App on one stage.
- **The ID token** is Home's own for the **Session**, issued to Home's Auth0 client. Home keeps it in its encrypted Session cookie, as the Shell does, within the same 6 KB budget. A package keeps its ID token only when it holds a signing key.
- **The App checks** what 0091 lists, in the same order and by the same code, with Home's public keys and Home's client in place of the Shell's: the assertion, the ID token and its `sid`, its age (the Session's hour plus 120 seconds), then the sign-out record and, where **Impersonation** is on, the Impersonation record.
- **The key's private half** is linked to Home alone. The public halves, a list so that the key can rotate, and Home's client id go to SSM, at `/poc/<stage>/platform/home-credential/public-keys` and `…/client-id`, which `platformLinks()` rebuilds as the `HomeCredential` link.

**An App takes Home's credential only where Home reads.** Its check is a function of its own, `checkHomeCredential`, which an App calls in an endpoint that only reads. The Tool endpoints ([0092](./0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)) refuse Home's credential, so Home can't run a **Tool**, let alone one that acts, and Home's endpoints refuse the Shell's.

**This amends 0091**, under which only the Shell signs with a Session's ID token and only the Shell keeps one. It leaves these as they are:

- **Isolation** ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): Home signs with its own Session and key, asking the Shell for nothing, so it reads from the Apps in Isolation too.
- **Framing** ([0001](./0001-compose-apps-with-cross-origin-iframes.md)): nothing about the User, and no credential, crosses `@poc/frame` or reaches a browser.

## Considered Options

- **The Shell signs for Home**, through an endpoint of its own: one key. But Home would need the Shell to show a page, which Isolation rules out, and the Shell would hand out credentials to whoever could ask as Home.
- **Home shares the Shell's key**: no new key or parameters. But then Home could sign as the Shell, for any App's Tools, and one leak would cost both.
- **`checkCredential` takes Home's too**, as it does the gateway's: no second function. But every Tool endpoint would accept it at once, and the refusal to act would rest on each of them telling the two apart.
- **Home's page asks the Apps from the browser**: their Session cookies are on their own origins, so it would take CORS with credentials on each App.

## Consequences

- A compromised Home can read, as the Users signed in to it and while their ID tokens are young enough, what Apps offer Home. It can't run a Tool, or name a User who hasn't signed in.
- Home's Session cookie grows by the ID token, to about what the Shell's measures. A unit test holds it to the budget.
- A Home Session open when this shipped has no ID token. Home can sign no credential for it, and says so (`no-id-token`), until the User signs in again, within the hour.
- The parameters joined the Shell–App contract additively, so neither the Contract level nor the **Contract floor** moved ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). An External App deploys without them, its link empty, and refuses Home's credential as `not-configured`. It reads them only as it deploys, so the platform goes first, or the App deploys again.
