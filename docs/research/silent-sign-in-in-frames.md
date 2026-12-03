# Silent sign-in for an App in the Shell's frame

Research for [#2](https://github.com/recipher/poc/issues/2), under the map [#1](https://github.com/recipher/poc/issues/1). Researched 2026-12-03.

**Question.** An **App** is a cross-origin iframe inside the **Shell** (or a **Bridged Shell**). Can an App with no Session of its own get one silently from Auth0's existing SSO session while framed, and if not, how does the frame get a top-level sign-in?

## Answer

**Yes on `qa`, with an Auth0 custom domain under `testglobal.net`; not reliably without one.**

- Auth0 supports silent sign-in with `/authorize?prompt=none`: it never shows UI and returns either a code or an error (`login_required`, `consent_required`, `interaction_required`). It works in a frame because it never renders the login page, which can't be framed.
- What decides success is whether the browser sends Auth0's session cookie (`auth0`, `SameSite=None; Secure`) to `/authorize` from inside the frame. On Auth0's own domain (`<tenant>.auth0.com`) that request is cross-site, so Safari blocks the cookie and Firefox partitions it. Both answer `login_required` even though the User is signed in. Chrome sends it only because it still allows third-party cookies by default.
- With a custom domain such as `poc-auth.qa.testglobal.net`, Auth0 is same-site with the Shell and every App. All three browsers then treat its cookie as first-party in the frame, so silent sign-in works everywhere.
- Every Auth0 plan, Free included, allows a custom domain (Free: one), but the tenant needs a credit card on file. It isn't charged.
- When silent sign-in fails, the frame can't send itself to Auth0's login page (it can't be framed) or move the top window without a user gesture. Either it asks the Shell, which is top-level, to do the sign-in, or the User clicks a `target="_top"` link or button in the frame.

## Findings

### 1. Auth0: `prompt=none` and the two response modes

- `prompt=none` tells Auth0 it "must not display any user interaction". Auth0 returns a normal success response or an error. `login_required` means there is no Auth0 session, so "silent authentication is not possible". `consent_required` and `interaction_required` mean the User is signed in but has to see a page first. On any of these errors the App has to start a normal sign-in without `prompt=none`. ([Auth0: Configure Silent Authentication](https://auth0.com/docs/authenticate/login/configure-silent-authentication))
- `response_mode=web_message` is Auth0's own iframe mechanism: Auth0 serves a page in a hidden iframe that sends the result to the parent with `postMessage()`, avoiding "any visible page redirects or state loss". The parent's origin has to be in the application's **Allowed Web Origins**, otherwise the call times out. This mode suits SPAs that hold tokens in the browser. (same source)
- `response_mode=query` (redirect): the code comes back on the callback URL's query string for the server to exchange. This fits our Apps: React Router SSR servers that should each hold their own Session cookie. A framed App navigates its own frame to `/authorize?prompt=none&…`, and Auth0 redirects the frame back to the App's callback, where the App's server sets its own cookie. The App's origin is same-site with the Shell, so that cookie works in the frame (map Notes). Auth0 doesn't document redirect mode inside an iframe as a separate case. But no Auth0 page renders in the frame on this path: Auth0 answers with a redirect, either with a code or with an error. So the login page's anti-framing headers (below) never apply. _Inference: confirm with a spike._
- Auth0's login pages can't be framed: New Universal Login always sends `X-Frame-Options: deny` and `Content-Security-Policy: frame-ancestors 'none'`. Only Classic Universal Login can turn this off. ([Auth0: Clickjacking protection for Universal Login](https://auth0.com/docs/troubleshoot/product-lifecycle/past-migrations/clickjacking-protection-for-universal-login))
- Auth0 itself says browser third-party-cookie controls break iframe silent authentication. In Safari, ITP "prevents the Auth0 Single Page Application (SPA) SDK from using hidden iframes to perform silent authentication". The fix it recommends is a custom domain on "a subdomain of the application website domain". Its other suggestion, Refresh Token Rotation, only renews tokens the app already holds, so it can't give a new App its first Session. ([Auth0 Support: token renewal in Safari with ITP](https://support.auth0.com/center/s/article/troubleshoot-auth0-token-renewal-issues-in-safari-with-itp-enabled); [Auth0: Configure Silent Authentication](https://auth0.com/docs/authenticate/login/configure-silent-authentication))
- The custom domains page also warns that "some browsers, by default, make it difficult to communicate in an iFrame if you don't have a shared domain." ([Auth0: Custom Domains](https://auth0.com/docs/customize/custom-domains))

### 2. Auth0's session cookie

- Auth0's session layer is the `auth0` cookie (with `auth0_compat` as a fallback for browsers without `SameSite=None`), plus `did` for attack protection. ([Auth0: Authentication API Cookies](https://auth0.com/docs/manage-users/cookies/authentication-api-cookies))
- `auth0` is set `SameSite=None` and needs HTTPS "regardless of environment". ([Auth0: SameSite Cookie Attribute Changes](https://auth0.com/docs/manage-users/cookies/samesite-cookie-attribute-changes))
- With a custom domain, the cookies belong to the custom hostname. (Authentication API Cookies, above.) So the SSO session exists only on the host the User signed in through, and every package has to use the custom domain, not `<tenant>.auth0.com`. Switching to a custom domain invalidates existing sessions. ([Auth0: Custom Domains](https://auth0.com/docs/customize/custom-domains))

### 3. Browsers

"Site" here means scheme plus registrable domain: `poc-platform.qa.testglobal.net`, `poc-worker.qa.testglobal.net` and `poc-auth.qa.testglobal.net` are all the site `https://testglobal.net`. `<tenant>.auth0.com` is a different site.

|             | `<tenant>.auth0.com` in the frame (cross-site)                                                                                                                                                                                                                                                                           | Custom domain under `testglobal.net` (same-site)                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| **Chrome**  | Cookie sent: Chrome doesn't block third-party cookies by default, only in Incognito or if the user turns blocking on. Google dropped its phase-out (April 2025) and is keeping user choice. Fragile: fails in Incognito and for anyone who blocks them.                                                                  | Sent: first-party.                                                                                              |
| **Safari**  | **Blocked.** ITP "by default blocks all third-party cookies. There are no exceptions." Only the Storage Access API can get access.                                                                                                                                                                                       | Sent: "sub.news.example is considered first-party when loaded under news.example." But see the 7-day cap below. |
| **Firefox** | **Partitioned.** Total Cookie Protection, on by default since Firefox 103, keys cookies by the top-level site, so the frame sees an empty `auth0.com` jar under `testglobal.net`. Its heuristics, which can grant storage access after an opener or navigation flow, are "transitional" and "should not be relied upon". | Sent: not a third party, so not partitioned.                                                                    |

Sources: [MDN: Third-party cookies](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies); [Privacy Sandbox: Next steps for Privacy Sandbox and tracking protections in Chrome](https://privacysandbox.google.com/blog/privacy-sandbox-next-steps); [WebKit: Tracking Prevention in WebKit](https://webkit.org/tracking-prevention/); [WebKit: Full Third-Party Cookie Blocking](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/); [MDN: State Partitioning](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/State_Partitioning).

**Safari's 7-day cap on a CNAMEd custom domain.** ITP "caps the expiry of cookies set in so-called third-party CNAME-cloaked HTTP responses to 7 days". It counts a subdomain as cloaked when it resolves through a CNAME that differs from both the first-party domain and the top frame host's own CNAME. An Auth0 custom domain is a CNAME to Auth0's edge, and our hosts sit on CloudFront, so in Safari the `auth0` cookie on `poc-auth.qa.testglobal.net` would probably last at most 7 days. ITP has a similar cap for third-party IP-address cloaking. This shortens how long the SSO session survives in Safari. It doesn't stop silent sign-in while the cookie lives. ([WebKit: CNAME Cloaking and Bounce Tracking Defense](https://webkit.org/blog/11338/cname-cloaking-and-bounce-tracking-defense/); [WebKit: Tracking Prevention](https://webkit.org/tracking-prevention/)) _Applying this to Auth0 is an inference: check the cookie's expiry in Safari on `qa`._

**Storage Access API**, the cross-site alternative to a custom domain. A frame can call `document.requestStorageAccess()` to get its unpartitioned cookies. It needs a user gesture and may prompt. In Safari it's the only route for third-party cookies. It's a per-browser, per-User step on Auth0's origin, which we don't control, so it doesn't fit silent sign-in. ([MDN: State Partitioning](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/State_Partitioning); [WebKit: Tracking Prevention](https://webkit.org/tracking-prevention/))

### 4. Auth0 plans and custom domains

- Auth0's pricing lists custom domains on every plan: Free (1), Essentials, Professional and Enterprise. The footnote: "credit card verification required for custom domains." ([Auth0 Pricing](https://auth0.com/pricing.md))
- "To set up a free custom domain, Auth0 tenants must have a valid credit card on file … The credit card will not be charged." Auth0-managed certificates are available to all. Self-managed certificates (for a reverse proxy) need Enterprise. ([Auth0: Custom Domains](https://auth0.com/docs/customize/custom-domains))
- So one custom domain per tenant is enough, and it's allowed on any plan once a card is on file: `poc-auth.qa.testglobal.net` for the `qa` tenant.

### 5. When silent sign-in fails: getting a top-level sign-in

- A cross-origin frame "is allowed to redirect the top-level page using `top` only if the frame has sticky activation". Without it, the browser blocks the navigation or asks the User (the "framebusting intervention"). ([MDN: `<iframe>`, Top navigation in cross-origin frames](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe)) A User's click in a frame also activates the frames that contain it, whatever their origin. ([Chrome: Making user activation consistent across APIs](https://developer.chrome.com/blog/user-activation))
- The App's own frame can't show Auth0's login page (finding 1).
- What's left:
  1. **Ask the Shell.** The App sends a message over `@poc/frame` and the Shell, which is top-level, navigates itself to sign-in, returning to the current Shell URL. No gesture is needed because the Shell is navigating its own window. In a Bridged Shell, the Shell is itself a frame (same-site, inside the Bridge), so it has to pass the request up to the Bridge, which is top-level on the App's Own URL and can sign in there.
  2. **A User gesture in the frame.** A "Sign in" link with `target="_top"`, or a button, gives the frame the activation it needs to navigate the top window to Auth0, returning to the Shell URL or Own URL.
  3. A popup (`window.open` on a click) avoids leaving the page, but popups get blocked and are awkward on mobile.
- Because every page needs sign-in, the top-level page (the Shell, or the Bridge on an Own URL) signs the User in with a normal redirect before any App is framed. So by the time an App loads, an Auth0 session usually exists, and the fallback is needed mainly when that session has ended (see the map's "Not yet specified").

### 6. Local dev (`sst dev`, `localhost`)

- The dev tenant has no hostname that's same-site with `localhost`, so Auth0 is cross-site from every framed App. Silent sign-in in the frame works in Chrome's default settings, but not in Safari or Firefox (finding 3). Those fall back to finding 5.
- Auth0 notes that even for first-party applications, "a login confirmation prompt may still appear when the application uses a non-verifiable callback URI (such as `localhost` …)". In that case `prompt=none` would return `consent_required`. Whether this applies to an identity-only request (OIDC scopes, no API audience) isn't documented: check on the dev tenant. ([Auth0: User Consent and Third-Party Applications](https://auth0.com/docs/get-started/applications/confidential-and-public-applications/user-consent-and-third-party-applications))
- `localhost` ports are all the same site, so each App's own Session cookie still works in its frame (map Notes).

## For "How does each App learn the User?"

- **Each App can get its own Session silently**: its server redirects its own frame through `/authorize?prompt=none` (redirect mode, `response_mode=query`) and sets its own cookie on the callback. No messages through the Shell are needed, provided Auth0 is on a custom domain under `testglobal.net`.
- **The custom domain is needed, not just accepted** (it was accepted while charting, if needed): without it, silent sign-in fails in Safari and Firefox. The `qa` tenant needs a card on file. Any plan works.
- **Every package must use the custom domain** as its Auth0 domain and issuer, or the SSO session won't be shared.
- **Plan for silent sign-in failing**: `login_required` (session ended, or a 7-day Safari cap) and, on localhost, possibly `consent_required`. The App then has to get a top-level sign-in via the Shell (or the Bridge) or a User click with `target="_top"`.
- **Dev is degraded**: silent sign-in in frames works only in Chrome. Safari and Firefox take the fallback path.

## Open points to verify by spike

- Redirect-mode `prompt=none` inside a cross-origin iframe on `qa`, in all three browsers.
- The `auth0` cookie's expiry in Safari on the custom domain (7-day cap?).
- `consent_required` on `localhost` for an identity-only request.
