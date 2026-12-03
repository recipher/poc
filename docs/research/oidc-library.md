# Which OIDC library suits React Router SSR apps with Auth0?

Research for [#3](https://github.com/recipher/poc/issues/3), under the map [#1](https://github.com/recipher/poc/issues/1). Checked on 2026-12-03 against npm, the libraries' source on their default branches, and Auth0's docs.

The Shell and every App are React Router framework apps on `react-router@^8.5.3`, SSR on Lambda. Each sets up its root with middleware already (`frameMiddleware` in `packages/frame/src/app.server.ts`). Each origin keeps its own cookie, so every package runs its own code flow, callback, Session cookie and logout against the same Auth0 tenant.

## Answer

Use **`@auth0/auth0-server-js`** (Auth0's GA server foundation, 1.x) directly, wrapped in a small React Router middleware and an `/auth/*` route that we own and share between the Shell and the Apps (alongside `@poc/frame`, or as a new package).

- **`@auth0/auth0-react-router`** is the React Router–specific SDK, but it is still `1.0.0-beta.2`. Its handlers are thin wrappers over `auth0-server-js`, and they don't fit two of our needs: a failed `prompt=none` callback, and the offline e2e stub. Use its source as a reference implementation (its middleware and cookie handler are short), and look at it again when it reaches GA.
- **`openid-client`** is the certified, well-kept OIDC core under Auth0's own SDK, but on its own it leaves us to build the Session store, verify logout tokens and build Auth0's logout URL.
- **`remix-auth`** is ruled out. Its OAuth2 strategy doesn't verify ID tokens, it has no back-channel logout, and the community Auth0 strategy is stale.

## Comparison

|                         | `@auth0/auth0-react-router`                                                                                                                        | `@auth0/auth0-server-js`                                                                                    | `openid-client`                                                       | `remix-auth` (+ strategy)                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Status                  | Beta: `1.0.0-beta.0` to `beta.2`, Aug–Sep 2026; repo active [1]                                                                                    | GA `1.17.0` (2026-10-23), `1.18.0-beta.0` (2026-11-20); repo active [2]                                     | `6.9.1`, v6 gets features and fixes; certified RP [3]                 | `5.0.0` (2026-11-16) [4]; `remix-auth-auth0` `2.2.0`, last change 2025-04 [5] |
| Owner                   | Auth0                                                                                                                                              | Auth0                                                                                                       | Filip Skokan (sponsored by Auth0)                                     | Sergio Xalambrí; Auth0 strategy is third-party                                |
| Code flow + callback    | `handleAuth` on `/auth/*` [1]                                                                                                                      | `startInteractiveLogin` / `completeInteractiveLogin` [2]                                                    | `buildAuthorizationUrl` / `authorizationCodeGrant` [3]                | `OAuth2Strategy` (OAuth2 only: no ID token or `nonce` checks) [4]             |
| `prompt=none`           | Only through `handleLogin(..., { authorizationParams })` in our own route. A `login_required` callback becomes a `CallbackError` text response [1] | Any `authorizationParams`. `login_required` arrives as `TokenByCodeError` with `cause.error` [2]            | Any parameter. `AuthorizationResponseError` [3]                       | `authenticate(request, { prompt })`. `OAuth2RequestError` [4]                 |
| Back-channel logout     | Yes, with `sessionStore` [1]                                                                                                                       | `handleBackchannelLogout(logoutToken)`, verifies the token and calls `SessionStore.deleteByLogoutToken` [2] | No logout-token API: build it with `jose` [3]                         | No                                                                            |
| Pluggable Session store | `sessionStore` option, or a stateless JWE cookie by default [1]                                                                                    | `StatelessStateStore` (cookie) or `StatefulStateStore` with our `SessionStore` [2]                          | None: ours to build                                                   | React Router `SessionStorage`, built by us [4]                                |
| React Router middleware | `auth0Middleware` puts the Session and User in context (RR ≥ 7.9; built and tested against RR `^8.3.0`) [1]                                        | None. We write it, about 30 lines [2]                                                                       | None                                                                  | None                                                                          |
| Offline e2e stub        | Can't point it elsewhere: `Auth0Server` doesn't expose `customFetch` [1]                                                                           | `customFetch` reaches discovery, token and JWKS [2]                                                         | `customFetch`, plus `allowInsecureRequests` for an `http://` stub [3] | Any discovery URL                                                             |

## Findings

### `@auth0/auth0-react-router`: right shape, too early

- Auth0's SDK for React Router v7+. The README says it's a "Beta release. APIs may change before GA", and that it "consumes" `@auth0/auth0-server-js` "rather than re-implementing OIDC, session, and token logic" [1]. npm lists `1.0.0-beta.0` (2026-08-24) to `1.0.0-beta.2` (2026-09-03), and nothing since. The repo was last pushed 2026-12-02 [1].
- The peer dependency is `react-router >=7.0.0`, and the dev dependency is `react-router ^8.3.0`, so it's built against v8 [1].
- `auth0Middleware` decrypts the Session cookie, sets `auth0SessionContext` and `auth0UserContext`, and adds any `Set-Cookie` from a rolling Session or a refresh to the response (`src/server/middleware.ts`) [1]. That's the shape we want next to `frameMiddleware`.
- Setup: one `Auth0Server` per app, configured from `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SESSION_SECRET` and `AUTH0_APP_BASE_URL`, plus a splat route `auth/*` that calls `handleAuth`. That route serves `/auth/login`, `/auth/callback`, `/auth/logout` (POST only) and `/auth/backchannel-logout` [1]. `rootAuthLoader` and `Auth0Provider` need the root route's id to be `root` [1].
- `sessionStore`: "When provided, sessions are stored server-side and the cookie holds only an encrypted session ID — enabling backchannel logout. When omitted the SDK defaults to stateless encrypted-cookie sessions" (`src/server/auth0-server.ts`) [1].
- Gaps for us:
  - **`prompt=none`.** `handleLogin` reads only `returnTo` from the query string, and other parameters only from `options.authorizationParams` (`src/server/handlers.ts`). That contradicts the README's claim that `handleLogin` reads `connection`, `screen_hint` "and any other `authorizationParams` from the search params automatically". When Auth0 returns `error=login_required`, `handleCallback` wraps it in a `CallbackError`, and `handleAuth` turns that into a plain-text error response [1]. Silent sign-in would need our own callback route that calls `auth0.serverClient.completeInteractiveLogin` itself. At that point we're using `auth0-server-js` anyway.
  - **The offline stub.** `Auth0Server` hands `ServerClient` only the domain, client, secret, scope, audience and stores, with no `customFetch` [1]. `auth0-server-js` discovers from the hard-coded `https://${domain}` [2], so the e2e suite can't send it to a local `http://` stub.
  - `registerAuth0Instance` keeps one instance per module, and `rootAuthLoader` needs the root id `root`. Both are fine for one app per Lambda, but they're conventions we'd inherit.

### `@auth0/auth0-server-js`: the recommended base

- Auth0's framework-neutral server SDK, in the `auth0/auth0-auth-js` monorepo (pushed 2026-12-03). The README says it "is designed to be used as a building block for building framework-specific authentication SDKs" [2]. GA at `1.17.0`, with frequent releases. It depends on `@auth0/auth0-auth-js`, which depends on `openid-client ^6.8.0` and `jose` [2][6].
- We supply a `CookieHandler`. Built-in stores: `CookieTransactionStore` for PKCE, state and nonce; `StatelessStateStore` for a Session in an encrypted cookie; `StatefulStateStore`, where the cookie holds only an encrypted Session id and our `SessionStore` (`get`, `set`, optional `update`, `delete`, `deleteByLogoutToken`) holds the data [2]. "The store also has to expire sessions: the SDK only removes a row on logout" [2]. Defaults: 1 day of inactivity, 3 days absolute [2].
- Cookie defaults: `httpOnly`, `SameSite=Lax`, `Secure` (`store/stateless-state-store.ts`, `store/cookie-transaction-store.ts`) [2]. `Lax` is enough inside the Shell's frame because all our hosts are same-site (map #1 Notes).
- `authorizationParams` can be set on the client and per call, and they are merged. "Any arbitrary custom parameter" passes through to `/authorize` [2]. So `prompt: 'none'` is a per-call option. On the callback, `completeInteractiveLogin` passes the URL to `openid-client`'s `authorizationCodeGrant` and rethrows any error as `TokenByCodeError`, with the OAuth `error` (such as `login_required`) on `cause.error` (`auth0-auth-js/src/auth-client.ts`, `errors.ts`) [6]. A missing transaction cookie throws `MissingTransactionError` [2].
- Back-channel logout: `serverClient.handleBackchannelLogout(logoutToken, storeOptions)` verifies the logout token against the tenant's JWKS and calls `deleteByLogoutToken({ sid, sub, iss })` on the store. The docs include a Postgres example [2].
- Logout: `logout({ returnTo }, storeOptions)` clears the Session and returns Auth0's `/v2/logout` URL. `hint: 'id_token_hint'` or `'logout_hint'` skips Auth0's confirmation prompt when RP-Initiated Logout is on [2]. That URL is built from the hard-coded `https://${domain}/v2/logout` (`auth-client.ts`) [6].
- `customFetch` on `ServerClient` covers "every request the SDK makes: discovery, the token endpoint …, the JWKS fetch used to verify logout tokens" [2]. That's enough for the e2e suite to route Auth0 calls to a local stub. The browser's redirects to `/authorize` and `/v2/logout` would still name the Auth0 domain, and the stub would have to answer them.

### `openid-client`: solid core, too low-level here

- Filip Skokan's library, certified for the Basic, FAPI 1.0 and FAPI 2.0 RP profiles, sponsored by Auth0. It runs on Node, Deno, Bun and Workers. v6.x gets security fixes, bug fixes and new features [3]. `6.9.1`, pushed 2026-11-30 [3].
- The API covers discovery, `buildAuthorizationUrl`, `authorizationCodeGrant`, `refreshTokenGrant`, `fetchUserInfo` and `buildEndSessionUrl`. It has no logout-token verification and no Session or cookie handling [3]. Auth0's own SDK already wraps it with all of these.

### `remix-auth`: ruled out

- `5.0.0` (2026-11-16) "Replace[d] deprecated arctic with built-in OAuth2 client" [4]. Sessions are left to the app: you put what the strategy returns into React Router's `SessionStorage`, and logout just destroys it [4].
- `remix-auth/oauth2` supports discovery and `prompt` (`none`, `login`, `consent`, `select_account`), and raises `OAuth2RequestError` for `?error=`. But it exchanges the code and hands the raw tokens to your callback: no ID-token signature, `nonce` or `aud` checks (`src/strategies/oauth2.ts`) [4]. No back-channel logout.
- `remix-auth-auth0` `2.2.0` was last changed 2025-04 and depends on `arctic 3.6.0` [5]. `remix-auth-openid` `0.3.0` is pinned to `openid-client ^5` and was last published 2024-12 [7].

### Auth0 facts that bear on the choice

- **Back-channel logout is Enterprise-only.** It's "supported in all tenants with an Enterprise plan subscription". It needs the `sid` stored at login, an IdP-reachable TLS endpoint, and logout-token validation [8]. Which plan each tenant is on is unconfirmed (map #1 Notes), so one sign-out can't be designed around back-channel logout alone. It needs a front-channel fallback, such as the Shell sending the User through each App's logout, or a short Session plus `prompt=none` re-checks.
- **`prompt=none`** returns a code if the User has an Auth0 session, and otherwise `login_required`, `consent_required` or `interaction_required`. On those errors "the user must be redirected to the Auth0 login page without the `prompt=none` parameter" [9]. Browser blocking of third-party cookies degrades silent authentication [9]. It's done as a top-level redirect, and inside a frame Auth0's domain is cross-site (map #1 Notes). That makes the custom domain question in #1 relevant.

## Recommendation for the spec

1. Depend on `@auth0/auth0-server-js` in every package's server code.
2. Write one shared module that exports:
   - a React Router `CookieHandler` modelled on `auth0-react-router`'s `src/server/cookie-handler.ts`.
   - an `authMiddleware` modelled on `auth0Middleware`. It reads the Session into a `createContext` key and redirects to `/auth/login?returnTo=…` when there's none, so every page needs sign-in, including the Bridge and the 404. It must sit with `frameMiddleware`, and the order between the two (the Bridge is served before `next()`) is a design decision for a later ticket.
   - an `/auth/*` route with login (accepting `prompt`), a callback that maps `TokenByCodeError` with `cause.error === 'login_required'` to an interactive retry, logout, and back-channel logout.
   - a `customFetch` hook so the e2e suite can point discovery, the token endpoint and JWKS at the local stub.
3. Start with `StatelessStateStore`. Switch to `StatefulStateStore` (DynamoDB, say) only if back-channel logout is adopted, which depends on the tenant plan.
4. Look at `@auth0/auth0-react-router` again at GA. If it then exposes `customFetch` and lets the callback route handle `prompt=none` errors, it could replace the shared module.

## Sources

1. `@auth0/auth0-react-router`: [README](https://github.com/auth0/auth0-react-router/blob/main/README.md), [EXAMPLES](https://github.com/auth0/auth0-react-router/blob/main/EXAMPLES.md), source [`src/server/middleware.ts`](https://github.com/auth0/auth0-react-router/blob/main/src/server/middleware.ts), [`handlers.ts`](https://github.com/auth0/auth0-react-router/blob/main/src/server/handlers.ts), [`auth0-server.ts`](https://github.com/auth0/auth0-react-router/blob/main/src/server/auth0-server.ts), [`package.json`](https://github.com/auth0/auth0-react-router/blob/main/package.json); [npm](https://www.npmjs.com/package/@auth0/auth0-react-router).
2. `@auth0/auth0-server-js`: [README](https://github.com/auth0/auth0-auth-js/blob/main/packages/auth0-server-js/README.md), [EXAMPLES](https://github.com/auth0/auth0-auth-js/blob/main/packages/auth0-server-js/EXAMPLES.md) (Writing a session store, `authorizationParams`, Handle Backchannel Logout, Skipping the logout confirmation prompt), [`src/server-client.ts`](https://github.com/auth0/auth0-auth-js/blob/main/packages/auth0-server-js/src/server-client.ts), [`src/store/`](https://github.com/auth0/auth0-auth-js/tree/main/packages/auth0-server-js/src/store); [npm](https://www.npmjs.com/package/@auth0/auth0-server-js).
3. `openid-client`: [README](https://github.com/panva/openid-client/blob/main/README.md) (certification, runtimes, supported versions), [API docs](https://github.com/panva/openid-client/blob/main/docs/README.md); [npm](https://www.npmjs.com/package/openid-client).
4. `remix-auth`: [README](https://github.com/sergiodxa/remix-auth/blob/main/README.md), [v5.0.0 release](https://github.com/sergiodxa/remix-auth/releases/tag/v5.0.0), [`src/strategies/oauth2.ts`](https://github.com/sergiodxa/remix-auth/blob/main/src/strategies/oauth2.ts); [npm](https://www.npmjs.com/package/remix-auth).
5. [`remix-auth-auth0` on npm](https://www.npmjs.com/package/remix-auth-auth0) (version, dependencies, modified date).
6. `@auth0/auth0-auth-js`: [`src/auth-client.ts`](https://github.com/auth0/auth0-auth-js/blob/main/packages/auth0-auth-js/src/auth-client.ts), [`src/errors.ts`](https://github.com/auth0/auth0-auth-js/blob/main/packages/auth0-auth-js/src/errors.ts); [npm](https://www.npmjs.com/package/@auth0/auth0-auth-js).
7. [`remix-auth-openid` on npm](https://www.npmjs.com/package/remix-auth-openid).
8. Auth0 docs: [OIDC Back-Channel Logout](https://auth0.com/docs/authenticate/login/logout/back-channel-logout).
9. Auth0 docs: [Configure Silent Authentication](https://auth0.com/docs/authenticate/login/configure-silent-authentication).
