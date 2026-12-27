# The Shell proves the User to an App with a signed assertion carrying its Auth0 ID token

The **Assistant** runs in the **Shell**'s server and calls an **App**'s server for the signed-in **User**. No browser makes that call, so the App's own **Session** cookie isn't there, and the App has to learn the User another way. Until now it learned them only from its own ID token, and the Shell never vouched for anyone ([0004](./0004-each-package-signs-in-as-its-own-auth0-client.md)).

So the Shell sends a credential with each call, and it still doesn't vouch. The credential is an assertion the Shell signs, good for one minute and addressed to one App on one stage, which carries the Shell's own Auth0 ID token for the Session. **Auth0 names the User and the Shell only addresses the call**: the assertion makes no claim about the User, and the App takes `sub`, name, email and `sid` from the ID token alone.

**What the App checks**, in one shared function in `@poc/auth`, in this order:

1. The assertion: signed by the Shell's key, issued by the Shell, addressed to this App on this stage, and within its minute, which the App holds it to whatever the assertion claims.
2. The ID token: signed by one of Auth0's keys, issued by this tenant to the Shell's client, with a `sid`.
3. The ID token's age: no older than a Session may be, its hour plus the 120 seconds a reply may last, whatever the token's own expiry says. Auth0's ID tokens are good for ten hours, and a Session isn't.
4. The sign-out record, and where **Impersonation** is on the Impersonation record, both by `sid` ([0005](./0005-sign-out-is-recorded-server-side-by-sid.md), [0015](./0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). If either can't be read, the App refuses.

It yields the User and `sid` that a page's request gives the App's code, so FGA is asked as that User ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). During an Impersonation the Shell sends its Session's own ID token, the **Impersonator**'s, and the App finds the **Impersonated User** itself, yielding both.

**The signing key** is an ECDSA P-256 key pair the deploy makes. The private half is linked to the Shell alone. A **Platform App** links the public half, and an **External App** rebuilds that link from one SSM parameter per stage, `/poc/<stage>/platform/credential/public-keys` ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It holds a list, so a key rotates by publishing the next one beside it, letting each External App deploy, and only then signing with it. An App without the key refuses every credential.

**The ID token** is kept in the Shell's encrypted Session cookie, which dropped it before. Only the Shell's keeps one. (_Amended by [0107](./0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md): Home signs credentials too, with a key of its own, and keeps its own ID token to carry in them. An App takes them only where it reads for Home, never at its Tool endpoints._)

**This amends 0004's "each package's server learns the User from its own ID token"**: for a call from the Shell's server, an App learns the User from the Shell's ID token. The rest of 0004 stands. Pages still sign in as the App's own client, nothing about the User crosses `@poc/frame`, and the Shell is still not an identity provider, since the name on the call is Auth0's. (_Amended by [0101](./0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md): an App also takes a credential from the gateway **External agents** use, signed with a key of its own and carrying an Auth0 access token in place of the ID token._)

**Auth0 advises against calling an API with an ID token**, and this does it knowingly. An ID token's audience is the client that signed the User in, not the API being called. So an API that accepts one can't tell the token was meant for it, or which caller presented it: any client's ID token for the same User would do, and one leaked from anywhere could be replayed to every API. It also carries no scopes, so it says who the User is and nothing of what the caller may do. The Shell's signature answers the missing audience. The assertion names the one App and stage the call is for, lasts a minute, and proves the caller holds the Shell's key. The App also requires the ID token to be the Shell's own client's, so an App's ID token, which any App's server holds, is worth nothing here. What the User may do is FGA's to say, asked by the App as that User, as for a page.

## Considered Options

- **The Shell signs an assertion that names the User**: simpler, with no ID token to keep. But the Shell would be an identity provider every App must trust, which 0004 rejected, and a compromised Shell could name any User, an **Administrator** included.
- **An Auth0 access token for an API per App**: what Auth0 advises. Each App would become an API in the tenant with its own audience, the Shell's sign-in would ask for all of them or exchange tokens per call, and the Session cookie would hold an access token per App. That's new Auth0 resources per stage and per External App, for the audience the assertion already gives.
- **The ID token alone, as a bearer token**: no key pair. But then any package's ID token would open every App's tool endpoints, for its ten hours.
- **The App's own Session cookie, forwarded by the Shell**: the Shell's server never sees it. It belongs to the App's origin.
- **The ID token in a DynamoDB record by `sid`, in place of the cookie**: kept as the fallback if the cookie grew too large. It would add a table, and a read per call.

## Consequences

- A stolen credential opens one App's tool endpoints, as one User, for about a minute. It may be reused within that minute: Apps keep no list of those they've seen.
- A compromised Shell can act as the Users signed in to it, for as long as their ID tokens are young enough, and as nobody else. It can't name a User who hasn't signed in.
- The Shell's Session cookie grows by the ID token, encrypted and encoded: to 3,841 bytes in all as measured with a real Auth0 token on a personal stage, in two of the library's chunks (3,091 + 750, names included), inside the 10 KB of request headers the CDN lets through. A unit test in `@poc/auth` holds the whole cookie to a budget of 6 KB, with an ID token the size of the real one, so a token that grows fails the test before it fails a request.
- A Session open when this shipped has no ID token. The Shell can sign no credential for it, and says so, until the User signs in again, within the hour.
- The credential is accepted only where an App asks for it, and a Session cookie isn't accepted there. It's never logged, stored or shown to a model: the check reports only why it refused.
- A User signed out mid-reply is refused at the next call. One blocked in Auth0 mid-Session isn't noticed until the Session's hour is up, as for a page.
- The platform's stage deploys before an External App that has re-vendored `@poc/auth`: its deploy fails without the published key. The parameter's name joined the Shell–App contract additively, so neither the Contract level nor the Contract floor moved ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).
- The assertion's audience is the stage and the App's slug, so both sides must agree on the stage's name: each reads its own SST app's, and an External App deploys to the stage it reads the platform's parameters from.
- Every App's check fetches Auth0's signing keys, once per server and again when a token names a key it doesn't hold. If they can't be fetched, the App refuses.
