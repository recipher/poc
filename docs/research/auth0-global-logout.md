# How can Auth0 end a Session everywhere?

Research for [#5](https://github.com/recipher/poc/issues/5), part of the map [#1](https://github.com/recipher/poc/issues/1). Researched 2026-12-03 from Auth0's docs and pricing page, the OpenID specs and Auth0's own SDK. Terms are from `GLOSSARY.md`.

## Answer in brief

- **Auth0 offers no browser-side way to end every package's session.** It doesn't support OIDC Front-Channel Logout or OIDC Session Management. Its `/oidc/logout` endpoint ends only Auth0's own session.
- **OIDC Back-Channel Logout is the only Auth0 feature that ends the sessions of the Shell and each App, and it needs the Enterprise plan.** The same is true of the Management API's session endpoints, and of Enterprise's longer session lifetimes. It also needs:
  - one HTTPS endpoint per Auth0 application that Auth0 can reach from the internet, so not `localhost` in `sst dev`;
  - a server-side store, so that a cookie-only session can be found and ended.
- **Without Enterprise, Auth0's own docs say to handle it in the application.** Either keep local sessions short and re-check Auth0 often, or have the applications tell each other about a sign-out. We own every package, so one option is a shared sign-out record, keyed by Auth0's session id (`sid`), that every package checks on each request. It covers sign-outs that start in the Shell or an App. It doesn't cover sessions that Auth0 ends itself, such as by expiry or an admin; a short local session lifetime bounds those.

## What Auth0 offers

### RP-Initiated Logout: `/oidc/logout` (all plans)

- It implements OpenID Connect RP-Initiated Logout 1.0. It "end[s] the SSO session and return[s] the browser to the application's logout URL". The parameters are `id_token_hint` (recommended), `logout_hint` (the `sid`), `client_id`, `post_logout_redirect_uri`, `federated`, `state` and `ui_locales`. ([Log Users Out of Auth0](https://auth0.com/docs/authenticate/login/logout/log-users-out-of-auth0))
- `post_logout_redirect_uri` must exactly match an entry in Allowed Logout URLs, including its query string: "Dynamic query parameter values are not supported." If neither hint is sent, or the hint doesn't match the browser's session, Auth0 shows a logout confirmation prompt. (same page)
- **It doesn't end the applications' sessions.** It "Invalidates the Single Sign-on (SSO) cookie in Auth0", and "Redirecting users to the logout endpoint does not cover the scenario" where users must be signed out of all their applications. ([Log Users Out of Applications](https://auth0.com/docs/authenticate/login/logout/log-users-out-of-applications))
- It also doesn't revoke refresh tokens. Auth0's support articles say refresh tokens stay valid after logout, and even after back-channel logout. ([Auth0 support: refresh token still works after back-channel logout](https://support.auth0.com/center/s/article/Refresh-token-with-token-flow-oauth-token-still-works-after-Back-channel-logout-invalidates-session))

### OIDC Front-Channel Logout and Session Management (not offered)

- Auth0 has no front-channel logout docs. A tenant's discovery document, such as `https://samples.auth0.com/.well-known/openid-configuration` fetched on 2026-12-03, advertises `backchannel_logout_supported` and `backchannel_logout_session_supported`, but neither `frontchannel_logout_supported` nor `check_session_iframe`. In the front-channel spec, `frontchannel_logout_supported` defaults to false when it is absent. ([OIDC Front-Channel Logout 1.0 §3](https://openid.net/specs/openid-connect-frontchannel-1_0.html))
- It wouldn't suit us anyway. Front-channel logout works by the OP rendering `<iframe src="frontchannel_logout_uri">`, and the spec warns that browsers "are starting to block access to third-party content by default". (§2, §4.1) Our packages are cross-site to Auth0's domain, so each package's cookie would be a third-party cookie inside that iframe.

### OIDC Back-Channel Logout (Enterprise only)

- **Plan:** Auth0 supports it "in all tenants with an Enterprise plan subscription". ([Back-Channel Logout](https://auth0.com/docs/authenticate/login/logout/back-channel-logout)) The pricing page lists "OIDC Back-Channel Logout" as "Not available" on Free, Essentials and Professional, and "Included" on Enterprise. ([Auth0 pricing](https://auth0.com/pricing))
- **How it works:** When an Auth0 session ends, Auth0 sends a signed Logout Token from server to server to the Back-Channel Logout URI of every application that took part in that session. Requests are queued, and "applications should tolerate eventual consistency". ([Back-Channel Logout](https://auth0.com/docs/authenticate/login/logout/back-channel-logout))
- **Triggers ("initiators"):** `rp-logout`, `idp-logout`, `password-changed`, `session-expired`, `session-revoked`, `account-deleted` and `email-identifier-changed`. The default mode, `custom`, always includes `rp-logout` and `idp-logout`. `all` enables every present and future initiator. They are set with `oidc_logout.backchannel_logout_initiators` on the client through the Management API. ([Initiators](https://auth0.com/docs/authenticate/login/logout/back-channel-logout/oidc-back-channel-logout-initiators)) Revoking a refresh token doesn't trigger it. ([Auth0 support](https://support.auth0.com/center/s/article/Revoking-refresh-token-does-not-trigger-Backchannel-session-logout))
- **Configuration:** `PATCH /api/v2/clients/{id}` with `oidc_logout.backchannel_logout_urls`. The Pulumi `auth0` provider exposes the same client fields. The URL must be HTTPS, reachable from the internet, and not a loopback or internal address. ([Configure Back-Channel Logout](https://auth0.com/docs/authenticate/login/logout/back-channel-logout/configure-back-channel-logout)) **So in `sst dev` on `localhost`, Auth0 can't call back-channel logout at all.** On `qa` it can, because every package is publicly reachable on `poc-*.qa.testglobal.net`.
- **What it asks of each package:**
  - an endpoint that validates the Logout Token: issuer, audience, `events`, no `nonce`, and a `sub` or `sid` claim ([Back-Channel Logout](https://auth0.com/docs/authenticate/login/logout/back-channel-logout); [OIDC Back-Channel Logout 1.0 §2.4–2.6](https://openid.net/specs/openid-connect-backchannel-1_0.html));
  - a way to find the session from `sid` or `sub` alone. The request carries no browser state: cookies "are not available when using back-channel communication", and locating the RP sessions is "implementation specific". (spec §2.7) A cookie-only session can't be found or deleted. The package must record "this `sid` is signed out" on the server, and check that record on every request.
- **Auth0's SDK does this with a store.** `express-openid-connect` mounts `/backchannel-logout` and says "You will also need a session store (like Redis)". It records logged-out `sid`/`sub` entries for as long as a session lasts, and checks each request against them with an `isLoggedOut` hook. ([express-openid-connect EXAMPLES.md](https://github.com/auth0/express-openid-connect/blob/master/EXAMPLES.md)) Auth0 has no first-party React Router SDK, so our packages would carry this pattern themselves, or share it from a package like `@poc/frame`.

### Management API session endpoints (Enterprise only)

- `GET`/`DELETE /api/v2/sessions/{id}` and `GET`/`DELETE /api/v2/users/{id}/sessions`: "available to customers on Enterprise plans". Deleting a session can fire back-channel logout through the `session-revoked` initiator. ([Manage User Sessions](https://auth0.com/docs/manage-users/sessions/manage-user-sessions-with-auth0-management-api))
- Universal Logout (global token revocation) ends a user's Auth0 sessions, revokes refresh tokens, and can trigger back-channel logout. But it is started from an upstream Okta Workforce identity provider, so it doesn't apply to us. ([Universal Logout](https://auth0.com/docs/authenticate/login/logout/universal-logout))

### Session expiry (all plans; lifetimes differ by plan)

- Tenant-wide idle and absolute timeouts, for persistent and non-persistent sessions, can be set in the Dashboard or through `PATCH /api/v2/tenants/settings`, so also through Pulumi. A post-login Action can override them for one login with `api.session.setExpiresAt` and `setIdleExpiresAt`. ([Configure Session Lifetime](https://auth0.com/docs/manage-users/sessions/configure-session-lifetime-settings))
- Maximums: Self-Service plans allow an idle timeout of up to 3 days and an absolute timeout of up to 30 days. Enterprise allows 100 and 365 days. ([Session Lifetime Limits](https://auth0.com/docs/manage-users/sessions/session-lifetime-limits))
- Expiry ends only Auth0's own session. A package's session lasts until its own cookie or record expires, unless back-channel logout's `session-expired` initiator is on.

### Re-checking Auth0 (all plans)

- `/authorize?prompt=none` "immediately send[s] a result" without showing anything to the user. Auth0 asks that silent checks run no more often than every 15 minutes, to avoid rate limits. ([Silent Authentication](https://auth0.com/docs/authenticate/login/configure-silent-authentication))
- Done as a top-level redirect, this is a first-party request to Auth0, so it works. Done inside a framed App, or in a hidden iframe, Auth0's cookie is a third-party cookie. Auth0 notes that browsers are "preventing access to third-party cookies". (same page) A custom domain such as `poc-auth.qa.testglobal.net` would make Auth0 same-site with every package, which the map already allows if research shows it's needed. Whether `prompt=none` redirects work inside a frame isn't confirmed here. Auth0's login page can't be framed, but a `prompt=none` response is a redirect, not that page.

## What comparable setups do

Auth0's own advice for non-Enterprise tenants, in [Log Users Out of Applications](https://auth0.com/docs/authenticate/login/logout/log-users-out-of-applications), offers two approaches:

1. **Keep local sessions short, and re-check Auth0 often** with silent authentication or `checkSession`. Mind the rate limits and third-party cookies.
2. **"Handle this entirely at the application level"**: the applications tell each other when a sign-out happens.

Several first-party apps that share a backend usually combine the two:

- **A shared sign-out record:** whichever package handles sign-out writes the Auth0 `sid` to a shared store. On `qa` that could be one DynamoDB table linked to all four packages through SST. The package then redirects to `/oidc/logout` with `id_token_hint`, and every package's middleware rejects sessions whose `sid` is in the record. This is the same record that back-channel logout would need, so it is the building block either way. On Enterprise, the back-channel endpoint would also write to it, which adds Auth0-side triggers such as expiry, password change and admin revocation.
- **A short local session lifetime**, or a periodic top-level `prompt=none` re-check. This catches sessions Auth0 ended by itself, which the shared record can't see without back-channel logout.
- **Telling open pages, as well as servers:** the Shell can tell the App in its frame to drop its state, by postMessage through `@poc/frame`. Same-origin tabs on Own URLs can be told with a `BroadcastChannel` or a `storage` event. Cross-origin tabs only find out on their next request to their server, which then rejects the signed-out session.

## Open points for the design

- Which plan each tenant is on is unconfirmed (map #1). Back-channel logout and the session APIs depend on Enterprise.
- One Auth0 application for all four packages, or one each: each application has its own back-channel URI and Allowed Logout URLs.
- The local dev tenant can't receive back-channel logout on `localhost` under any plan. Dev needs the application-level record anyway, or a tunnel.
- The e2e stub sign-in provider would need to model "Session ended elsewhere" through the shared record, since it never talks to Auth0.
