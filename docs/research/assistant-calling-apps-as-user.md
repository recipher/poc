# How can the Shell's server call an App as the signed-in User?

Research for [#897](https://github.com/recipher/poc/issues/897), under the map [#896 Assistant v2](https://github.com/recipher/poc/issues/896). Read in December 2026 from Auth0's, AWS's and MCP's docs, RFC 8693, and this repo's source at `a234a33f`. Nothing was run against a tenant or an AWS account. This is input to [#899](https://github.com/recipher/poc/issues/899), which makes the choice.

**Claims marked _(inference)_ are reasoned from the sources rather than stated by them. What couldn't be checked is in [Not verified](#not-verified).**

## Summary

|                                     | A. Auth0 access token per App                                             | B. Auth0 token exchange                                               | C. Assertion the Shell signs                   | D. IAM or Lambda invoke, User in the payload | E. From the browser                                |
| ----------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------- | -------------------------------------------------- |
| Who says who the User is            | Auth0                                                                     | On-behalf-of: Auth0. Custom: our Action                               | The Shell                                      | The Shell                                    | The App's own Session                              |
| Fits ADR 0004 as written            | Yes                                                                       | On-behalf-of yes, custom in effect no                                 | No: supersedes "never vouches"                 | No: the same                                 | Yes                                                |
| Auth0 plan                          | Any _(inference)_                                                         | On-behalf-of: any, but 2 a second on Free. Custom: Professional up    | None                                           | None                                         | None                                               |
| New Auth0 or AWS resources          | An API per App and stage, refresh tokens on the Shell's client, an Action | Those but the refresh tokens, and a second Auth0 client for the Shell | A signing key, or an account-wide AWS setting  | A Lambda or IAM-only URL per App, and grants | None                                               |
| Dev tenant                          | Yes                                                                       | On-behalf-of yes; custom depends on the plan                          | Not involved                                   | Not involved                                 | Yes, but silent sign-in never works on `localhost` |
| e2e stub today                      | No: needs APIs and refresh tokens added                                   | No: needs a token exchange faked                                      | Yes for a local key; STS or KMS would be faked | No: needs Lambda's API faked                 | Yes                                                |
| Sign-out, by `sid`                  | Only with `sid` added by an Action                                        | The same                                                              | Yes, if it carries `sid`                       | Yes, if it carries `sid`                     | Yes, already                                       |
| A User blocked mid-reply            | Not noticed until a token is renewed                                      | Not noticed until a token is renewed                                  | Not noticed                                    | Not noticed                                  | Not noticed                                        |
| Impersonation                       | Only if the App reads the record by `sid`                                 | The same                                                              | Yes                                            | Yes                                          | Yes, already                                       |
| What a leaked credential opens      | One App, as one User, until it expires                                    | The same                                                              | The same, for a minute or so                   | Nothing to leak beyond AWS credentials       | Nothing new                                        |
| What a compromised Shell opens      | Users whose refresh tokens it holds                                       | Users whose Shell tokens it holds (custom: any User)                  | Any User, by email                             | Any User, by email                           | Users with a page open                             |
| A reply survives a closed page      | Yes                                                                       | Yes                                                                   | Yes                                            | Yes                                          | No                                                 |
| Carries over to outside MCP clients | Yes: it's what the MCP spec asks for                                      | Yes, behind an MCP server                                             | The App's checks do, the credential doesn't    | No                                           | No                                                 |

**Viable for the Shell's server: A and C**, with B's on-behalf-of as a variant of A, and D as a narrower C. E works with no new trust, but gives up v1's server-run replies. The trade-off at the centre is **Auth0 naming the User (more to set up and store) against the Shell naming them (less to set up, but a compromised Shell can name anyone)**.

Three findings hold whichever is chosen:

1. **The credential should carry the Session's `sid`.** With it, an App can read the sign-out and Impersonation records for each call, as its middleware does for each page, and every option then behaves the same there.
2. **The App also needs the User's email.** FGA knows a User as `user:<lowercased email>` ([ADR 0033](../adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), and Auth0's access tokens carry only `sub`.
3. **Blocking a User doesn't stop them at once today either**, so no option is worse than the Apps unless its credentials outlive an hour.

## What the Apps do today

The bar for "behaves as the Apps do" ([`client.ts`](../../packages/auth/src/core/client.ts), [`sign-in.ts`](../../packages/auth/src/core/sign-in.ts)):

- **The Session is a stateless cookie**, absolute for one hour ([`lifetimes.ts`](../../packages/auth/src/core/lifetimes.ts)), holding only `sub`, `name`, `email`, `sid` and `auth_time`. The store deliberately drops the ID, access and refresh tokens: keeping them took real cookies past the 10 KB of headers the CloudFront function lets through.
- **Every request reads the sign-out record** by `sid`, with a consistent read, and fails closed with a 503.
- **It then reads the Impersonation record** by the same `sid`, where Impersonation is on, and hands on the Impersonated User.
- **Blocking "takes effect at the User's next sign-in, within an hour; their current Session continues"** ([Access's README](../../packages/access/README.md)).
- **An External App can already do all three reads.** `platformLinks()` gives it the Auth0 domain, the Shell's client id, and `GetItem` on both records ([`platform-links.ts`](../../packages/auth/src/platform-links.ts), [ADR 0025](../adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).

Work every server-side option shares:

- **A way past the sign-in middleware.** An App's root middleware answers any request without its Session cookie with sign-in, except under `/auth/*`. The tool endpoint needs its own check in place of the cookie's. The Shell has a precedent in `passSignedOutAt` ([`page-views.server.ts`](../../packages/shell/app/lib/page-views.server.ts)).
- **A contract change.** What the App accepts joins the Shell–App contract ([ADR 0024](../adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). It can be added additively.
- **A public endpoint.** Every App's server is an `sst.aws.React` site with no `protection` set, for which SST makes a public Function URL (`ssr-site.ts`, `protection.mode === "none"`). So the credential is the only thing guarding a tool endpoint on it. D is the exception.

## A. An Auth0 access token for each App

Each App becomes an Auth0 API with its own audience. The Shell asks for `offline_access` at sign-in, keeps the refresh token, and exchanges it for an access token per App.

**Features and plan.** Multi-Resource Refresh Tokens (MRRT) let one refresh token get access tokens for several APIs, each token "scoped to a single API", for first-party clients only ([MRRT](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token)). A client can have at most 10 MRRT policies ([configure MRRT](https://auth0.com/docs/secure/tokens/refresh-tokens/multi-resource-refresh-token/configure-and-implement-multi-resource-refresh-token)): five Apps fit, and all ten framed Apps would just fit. Neither page names a plan, where pages for limited features do, so any plan _(inference)_. The Free plan allows 30 `/oauth/token` requests a second ([Free limits](https://auth0.com/docs/troubleshoot/customer-support/operational-policies/rate-limit-policy/rate-limit-configurations/free-public)). `@auth0/auth0-server-js` 1.17 already has `getAccessToken({ audience })` with MRRT, and the Pulumi provider in use (3.57.0) has `ResourceServer` and refresh token policies (checked in the installed packages).

Without refresh tokens, a sign-in can ask for only one audience, so either every App shares it (and an App given a token could replay it to the others) or each App needs its own redirect.

**What changes here**

- The Shell's client gains the `refresh_token` grant. It's `authorization_code` only today ([`infra/auth.ts`](../../infra/auth.ts)).
- **The refresh token needs a home.** The Shell's cookie was trimmed for size, so a server-side store is likelier: an encrypted DynamoDB item by `sid`, say. The default refresh token lifetimes are far longer than our Session (30 days idle, [expiration](https://auth0.com/docs/secure/tokens/refresh-tokens/configure-refresh-token-expiration)), so they'd be set down.
- **A post-login Action adds the `sid` and email.** Neither access token profile has them ([token profiles](https://auth0.com/docs/secure/tokens/access-tokens/access-token-profiles)). `sid` is a restricted claim name, so it has to be namespaced, as `https://…/sid`; `email` isn't restricted ([custom claims](https://auth0.com/docs/secure/tokens/json-web-tokens/create-custom-claims)). The platform retired its last post-login Action in December 2026 ([development.md](../development.md)). On the shared dev tenant, each stage's Action would run on every developer's sign-ins.
- The deploying clients need more scopes, for APIs (resource servers) and Actions. An External App's `poc-<slug>-deploy` is limited on purpose to clients, client keys and connections ([external-apps.md](../external-apps.md)), so either it's widened or the platform declares each App's API.

**Sign-out.** Auth0's own state doesn't help: "Refresh tokens can remain active after a session has expired or been deleted, or after the user logs out" ([sessions](https://auth0.com/docs/manage-users/sessions/manage-user-sessions-with-auth0-management-api)). Signing out must also drop or [revoke](https://auth0.com/docs/secure/tokens/refresh-tokens/revoke-refresh-tokens) the refresh token. Access tokens already issued keep verifying until they expire, unless the App checks the record by `sid`. Online Refresh Tokens end with the session, but are in Beta, through an account manager ([online refresh tokens](https://auth0.com/docs/secure/tokens/refresh-tokens/online-refresh-tokens)).

**Blocked.** Auth0 documents that a blocked User can't log in ([blocking](https://auth0.com/docs/manage-users/user-accounts/block-and-unblock-users)), not what happens to a refresh. An API's access tokens last 24 hours by default, set per API ([lifetime](https://auth0.com/docs/secure/tokens/access-tokens/update-access-token-lifetime)), so they'd need an hour or less to match today's bar.

**Impersonation.** The token names the Impersonator, since Auth0 knows nothing of our record. The App must look it up by `sid`. An App that trusted `sub` or email alone would answer as the Administrator.

**What an External App does.** Checks the signature against the tenant's JWKS, then `iss`, `aud` (its own), `exp` and the calling client ([validation](https://auth0.com/docs/secure/tokens/access-tokens/validate-access-tokens)). `Auth0.domain` and `shellClientId` are already published. `iss` is "whichever domain you used to obtain the token" ([custom domains](https://auth0.com/docs/customize/custom-domains/configure-features-to-use-custom-domains)), so on `qa` it's the custom domain.

**What limits it.** The audience stops one App replaying a token to another. A refresh token is no use without the Shell's client secret. An API's access policy can be `require_client_grant`, so only the Shell's client gets tokens for it ([client grants](https://auth0.com/docs/get-started/applications/application-access-to-apis-client-grants)); otherwise another App's client could ask for that audience for its own signed-in User.

**e2e stub.** [`stub.ts`](../../packages/stub/src/stub.ts) allows only `authorization_code` and the `openid profile email` scopes. `oidc-provider` 9.16 supports refresh tokens, and audiences through `resource` rather than Auth0's `audience`, so the stub needs APIs, a translation and the custom claims.

## B. Auth0 token exchange

Two products share RFC 8693's grant. The RFC tells **delegation** (the token names the User, and the caller in `act`) from **impersonation** (the caller is "indistinguishable" from the User) ([RFC 8693 §1.1, §4.1](https://www.rfc-editor.org/rfc/rfc8693.html#section-1.1)). The Assistant's case is delegation.

### On-behalf-of

A service exchanges an access token it received for one to a downstream API, with the same `sub`, the new `aud`, and `act` naming the service ([on-behalf-of](https://auth0.com/docs/secure/call-apis-on-users-behalf/on-behalf-of-token-exchange)).

- **The Shell isn't in the shape it expects.** "Only Custom API clients associated with a resource server can use the OBO token exchange", and the incoming token's audience must be that resource server. So there'd be a "Shell API", a sign-in that asks for its audience, and a second Auth0 client (`app_type: resource_server`) that exchanges the Shell's own token for each App's.
- **What it buys over A**: no refresh token to keep, since the documented response has only an access token; `act` for audit; and a shape that suits a real middle tier later, such as one MCP server in front of the Apps.
- **What it costs over A**: the second client and API. The Shell's access token must still be kept for the Session's hour.
- **Plan**: the page names none, and the limits pages list it at **2 a second on Free**, 8 on B2B Essentials and Professional, and 30 on Enterprise ([Free](https://auth0.com/docs/troubleshoot/customer-support/operational-policies/rate-limit-policy/rate-limit-configurations/free-public), [B2B](https://auth0.com/docs/troubleshoot/customer-support/operational-policies/rate-limit-policy/rate-limit-configurations/essentials-professional-b2b), [Enterprise](https://auth0.com/docs/troubleshoot/customer-support/operational-policies/rate-limit-policy/rate-limit-configurations/enterprise-public)). One reply that uses five Apps would spend more than a Free tenant's second, unless the tokens are cached, as Auth0 advises.
- **Everything else is as A**: the Action (an exchange runs post-login Actions), `sid`, Impersonation, and what the App verifies.

### Custom Token Exchange

The Shell sends any token it likes, and an Action of ours validates it and calls `setUserById` ([Custom Token Exchange](https://auth0.com/docs/authenticate/custom-token-exchange), [examples](https://auth0.com/docs/authenticate/custom-token-exchange/cte-example-use-cases)).

- **Plan**: "B2C Professional, B2B Professional, and Enterprise". 4 a second on B2B plans' limits page, 15 on Enterprise.
- **It moves the vouching rather than removing it** _(inference)_: the Shell keeps no Auth0 token, so it would sign its own, which is C with Auth0 as a relay. Auth0 puts the risk plainly: without "strong validation", bad actors can authenticate "with someone else's user ID".
- Auth0 itself says to use on-behalf-of when the aim is only "to propagate delegation context between your own services".

## C. A short-lived assertion the Shell signs

The Shell signs a JWT for each call, and the App verifies it. A sketch: `iss` the Shell's URL, `aud` the App's slug and stage, `sub`, `email`, `sid`, `exp` about a minute away, and `jti`. No Auth0 plan, feature or scope is involved, and no token is stored.

**How it can be signed**

| Key                                              | The App verifies with                             | For                                                                                                  | Against                                                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A key pair, the private half linked to the Shell | A public key in SSM, or a JWKS route on the Shell | Local to sign, works in e2e as it is                                                                 | A key to rotate, held in state and in the Shell's environment                                                                                      |
| An AWS KMS asymmetric key                        | The same                                          | The private key never leaves KMS                                                                     | $1 a month for each key and $0.15 per 10,000 signatures ([KMS pricing](https://aws.amazon.com/kms/pricing/)); a network call to sign; faked in e2e |
| AWS STS `GetWebIdentityToken`                    | AWS's JWKS at the account's issuer URL            | No key of ours; IAM can fix the audience and lifetime                                                | Below                                                                                                                                              |
| A shared HMAC secret                             | The same secret                                   | Simplest, and `NudgesSecret` is a precedent ([`token.ts`](../../packages/nudge/src/server/token.ts)) | **Whoever can verify can also sign.** One secret for every App would let any App act as any User in the others, so it'd take one per App           |

**STS's version** is IAM outbound identity federation: a JWT for the calling role, lasting 60 to 3,600 seconds, with up to 50 tags of ours as claims ([API](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetWebIdentityToken.html), [claims](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_outbound_token_claims.html)). Points to know:

- It has to be [switched on for the whole AWS account](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_outbound_getting_started.html), and the Shell's role needs `sts:GetWebIdentityToken` and `sts:TagGetWebIdentityToken`.
- `sub` is the Shell's role, and the issuer is the account's, shared by every stage and role allowed to call it. So the App must check for this stage's Shell role, which the platform would publish. The User goes in `request_tags`.
- **Tag values can't hold a `|`** ([pattern](https://docs.aws.amazon.com/STS/latest/APIReference/API_Tag.html)), which every Auth0 `sub` has, nor some characters an email may have, so both need encoding.
- Under `sst dev` the role is the developer's own, so `sub` differs there.

**Sign-out.** The App checks `sid` on each call, so a sign-out stops the next tool call in a running reply. The Shell can check before signing too.

**Blocked.** Not noticed, as in the Apps today. The Shell's Session bounds it to the hour, plus the reply in flight (at most 120 s).

**Impersonation.** It works best if the assertion names the **Session's own User** and `sid`, and the App looks the Impersonated User up itself, as its middleware does. Then there's one rule, and the Shell never asserts an Impersonated User.

**What an External App does.** Verifies the signature, `iss`, `aud` and `exp`, then reads the records it already reads. This can sit in `@poc/auth`, vendored. The platform publishes one more parameter (a public key needs no `SecureString`). The App needs no Auth0 change. Rotation should publish the new key before using it, and since "the platform's values reach the External App only at its next deploy" (ADR 0025), a JWKS route rotates more easily than a parameter.

**What limits it.** `aud` stops replay to another App, and `exp` bounds a leak. Binding a write to a single use (`jti`) needs storage on the App's side, which matters to [#904](https://github.com/recipher/poc/issues/904) more than here. **The cost is the trust: whoever holds the key, or runs code in the Shell, can name any User, signed in or not.** The App can't tell, because the records hold only ended and impersonated Sessions, not live ones. ADR 0004 rejected handing over the User partly because it "would make the Shell an identity provider the Apps must trust". Its other reason, a Bridge with no Shell above it yet, doesn't apply to a call the Shell's server makes.

How much new trust that is, for #899 to weigh: the Shell is already the only starter of Impersonations in dev, and the writer of sign-outs everywhere. On `qa` and production, though, it can't make an App believe in a User.

**e2e stub.** With a local key pair, nothing changes: an External App's own suite can sign with a test key.

### A close relative: forwarding the Shell's ID token

Auth0 would still be the one naming the User, and an External App already has the domain and the Shell's client id to verify it with. But its `aud` is the Shell's client for every App, so any App could replay it to the others, it lasts 10 hours by default, and Auth0 says "ID Tokens should never be used to obtain direct access to APIs" ([ID tokens](https://auth0.com/docs/secure/tokens/id-tokens)). Not viable as it stands.

## D. AWS IAM, or invoking a Lambda directly

IAM proves that **the Shell** is calling, never who the User is. The User is plain data in the request, so this is C's trust without a signed User.

- **Direct `Invoke`** of a tools Lambda in each App. The payload is up to 6 MB ([Invoke](https://docs.aws.amazon.com/lambda/latest/api/API_Invoke.html)). The function isn't told which role called it: the context's `identity` is for Cognito only ([context](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-context.html)). So the grants are the whole check, and anyone with `lambda:InvokeFunction` on it can be any User, every developer with broad rights in the shared account included.
- **A Function URL with `AWS_IAM`** does tell the function the caller's ARN, in `requestContext.authorizer.iam` ([payload](https://docs.aws.amazon.com/lambda/latest/dg/urls-invocation.html)), and needs both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` ([access](https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html)). It can't be the App's site URL, which browsers reach through CloudFront unsigned, so it's a second function too.

**What it costs here.** A new function per App, in the App's VPC with its database, where the other options can use the App's server. The Shell stays outside the VPC, since Lambda's API is public. Grants cross SST apps: the External App either lets the Shell's role in by a resource policy or publishes its function's name. [`launch.server.ts`](../../external/holidays/app/sync/launch.server.ts) in Holidays already invokes a Lambda, but its own. New AWS resources and grants need the user's go-ahead (CLAUDE.md).

**Sign-out, blocking and Impersonation** work as in C, if the payload carries `sid`. **No credential can leak** beyond AWS's own temporary ones, and the endpoint isn't public: that's its advantage. **e2e** has no Lambda, so the stub would fake `Invoke`, or the suite would go around it. **Outside MCP clients** can't use it: they call over HTTP with bearer tokens.

IAM can also sit on top of C, as a second lock.

## E. From the browser

The panel's page calls the App, whose Session cookie goes along.

**Why it can work.** Cookies marked `SameSite=Lax` (the library's default) go with a `fetch` between origins of one site, and the Shell and Apps share one: `testglobal.net` on `qa`, `poc.localhost` in dev, as neither is on the [Public Suffix List](https://publicsuffix.org/list/) ([site](https://developer.mozilla.org/en-US/docs/Glossary/Site)). The App needs CORS for the Shell's origin with credentials. A preflight [never carries cookies](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS#preflight_requests_and_credentials), so it must be answered before the sign-in middleware.

**What's good.** ADR 0004 holds in full. Sign-out, blocking and Impersonation are exactly the App's own, an External App has no token to verify, and there's no new credential.

**What's hard**

- **The App's Session may not exist.** The cookie lasts an hour and appears only once that App has been framed. A `fetch` can't sign in: it'd take a hidden frame per App, and "on `localhost`, Auth0 never completes a silent sign-in in a frame" (ADR 0004), so in dev each App has to be opened first.
- **It breaks how replies run.** v1's reply "ignores a client disconnect" and is saved though the page has gone ([assistant README](../../packages/assistant/README.md)). Here each tool call is a trip from the Shell's server to the page, to the App, and back. Closing the page stops the reply.
- **Tool results come from the browser**, so the server can't trust them. The User can forge what the Assistant is told. That gives them no new access, but a stored Conversation could then hold made-up records.
- **Cross-site request forgery.** The `qa` zone's parent is shared with other teams (ADR 0004), and they're the same site, so `SameSite` doesn't keep them out. The App must check `Origin`, as the Assistant's routes do with `fromOrigin`.
- **MCP**: no carry-over. Outside clients have no Session cookie.

**It may still suit one step**: the User's click on Confirm is a browser request with the User present (#904).

### A hybrid: the App mints the token, the browser carries it

The panel asks each App for a short-lived token for itself, and gives it to the Shell's server to call that App with. `nudgeTokenLoader` is the same pattern: an App's server mints a token for its page, for a live Session only ([`react-router.server.ts`](../../packages/nudge/src/react-router.server.ts)). Each App trusts only its own key, the Shell vouches for nobody, a compromised Shell gets only Users who are there, and replies run on the server. It keeps E's first problem in full: the App's Session has to exist, in dev most of all. Not proven here; it's the one server-side option that needs neither Auth0 changes nor a change to ADR 0004.

## Outside MCP clients, later

The current spec (2026-07-28) makes an MCP server an OAuth 2.1 resource server. It must publish Protected Resource Metadata, must check that a token was issued for it as the audience, and "MUST NOT accept or transit any other tokens" ([authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/index.md)). Passing a client's token on to another API is [explicitly forbidden](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations.md). Authorization is optional in MCP, so an App may speak MCP to the Assistant with any of these credentials.

- **A carries over directly**: each App is already an Auth0 API with an audience. What's left is the metadata, client registration, consent for third-party clients, and Auth0's setting to accept MCP's `resource` parameter ([compatibility profile](https://auth0.com/ai/docs/mcp/guides/resource-param-compatibility-profile)).
- **B's on-behalf-of** is Auth0's documented answer for one MCP server in front of several APIs.
- **C doesn't block it.** If the App turns a credential into "this User, this `sid`" in one place, an Auth0 verifier can be added beside the assertion's. An outside client's token comes with no Shell Session, so what its `sid` check means is open in every option.
- **D and E** would need A or B added.

## Who can act as whom

| If this is compromised      | A, and B on-behalf-of                                                              | C, key pair                               | D                          | E                          |
| --------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------- | -------------------------- |
| One credential in a log     | That User in that App, until `exp` (set to an hour or less)                        | The same, for about a minute              | Nothing                    | Nothing new                |
| One App's server            | Nothing elsewhere, given `require_client_grant`: tokens it receives are for itself | The same                                  | The same                   | The same                   |
| The Shell's server          | Users with stored tokens, in every App                                             | **Any User, in every App**                | **Any User, in every App** | Users whose pages are open |
| The signing key alone       | Auth0's, not ours to lose                                                          | **Any User, in every App**, until rotated | No key                     | No key                     |
| The store of refresh tokens | Nothing without the Shell's client secret                                          | No store                                  | No store                   | No store                   |

In every option FGA still bounds each call to what the named User may do, and the App can accept the credential only at its tool endpoints.

## Not verified

- **Which Auth0 plan each tenant is on.** The sources disagree: Access's README says Auth0 keeps sign-ins "30 days on our plan", which [only Enterprise has](https://auth0.com/docs/deploy-monitor/logs/log-data-retention), while ADR 0005 reads as if we lack Enterprise. It decides custom exchange and on-behalf-of's rate. Check each tenant's dashboard.
- **That MRRT and on-behalf-of are on every plan.** Their pages carry no plan notice, and on-behalf-of has a Free limit, but no page says so outright.
- **Custom Token Exchange on B2C Professional.** The docs include it; [the pricing page](https://auth0.com/pricing) lists it only under B2B Professional.
- **Whether Auth0 refuses a blocked User's refresh, or an on-behalf-of exchange.** I found no Auth0 page that says so. Easy to test on the dev tenant.
- **Whether an Action sees the session id on a refresh or an exchange.** `event.session.id` is documented for the post-login trigger without a plan limit, but `event.refresh_token.session_id` is for Enterprise customers ([event object](https://auth0.com/docs/actions/reference/post-login/post-login-event-object)). **A and B rest on this**: without it, the Shell would have to send `sid` beside the token, unsigned.
- **That one first-party web app may exchange its own token on behalf of its User.** Auth0's examples always have a separate caller. Nothing found forbids it.
- **What STS charges for `GetWebIdentityToken`**, its rate limit, and whether the AWS account already has the feature on.
- **Latency.** Nothing was measured. A local signature makes no network call. KMS and STS add one per token, and Auth0 one per App per token lifetime.
- **Silent sign-in from a hidden frame** for an App that isn't shown (E and the hybrid), in each browser.
