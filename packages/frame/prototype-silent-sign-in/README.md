# PROTOTYPE: silent sign-in inside the Shell's frame

Throwaway spike for [Does silent sign-in work inside the Shell's frame in Chrome, Safari and Firefox?](https://github.com/recipher/poc/issues/9). It lives on the `prototype/silent-sign-in-in-frame` branch and is never merged.

`server.mjs` (Node, no dependencies) serves two hosts:

- **Shell** (`SHELL_ORIGIN`, top level): signs in at the top level and frames the App.
- **App** (`APP_ORIGIN/app`, in the frame): on load, it sends its own frame through `https://$AUTH0_DOMAIN/authorize?prompt=none&response_mode=query`. Its `/callback` shows `CODE` (Auth0 saw its session cookie in the frame) or the error (`login_required`, `consent_required`, …), and posts the result up to the Shell page.

There's no token exchange, so no client secret is needed.

## One-time setup (by hand: this is throwaway, not `infra/`)

1. **Auth0 (`qa` tenant)**
   - Add a custom domain `poc-auth.qa.testglobal.net` with Auth0-managed certificates. This needs a card on file. Add the CNAME it asks for to the `qa.testglobal.net` Route 53 zone, then verify it.
     - When `infra/` comes to manage the custom domain, either import this one or delete it first.
   - Create a **Regular Web Application**, `poc-spike-silent-sign-in`:
     - Allowed Callback URLs: `https://spike-shell.qa.testglobal.net:8443/callback, https://spike-app.qa.testglobal.net:8443/callback`
     - Allowed Logout URLs: `https://spike-shell.qa.testglobal.net:8443`
     - Note the Client ID.
   - Make sure there's a test User in a database connection that's enabled for the application.
2. **Auth0 (dev tenant)**, for the `localhost` check: create the same application with callbacks `http://localhost:5173/callback, http://localhost:5174/callback` and logout URL `http://localhost:5173`.
3. **Hosts**: add `127.0.0.1 spike-shell.qa.testglobal.net spike-app.qa.testglobal.net` to `/etc/hosts`.
4. **Certificates** (HTTPS matters: Chrome's same-site check includes the scheme):
   ```sh
   brew install mkcert nss && mkcert -install   # nss lets Firefox trust the CA
   cd packages/frame/prototype-silent-sign-in
   mkcert -cert-file spike.pem -key-file spike-key.pem spike-shell.qa.testglobal.net spike-app.qa.testglobal.net
   ```

## Run

The custom-domain run (the main question):

```sh
AUTH0_DOMAIN=poc-auth.qa.testglobal.net AUTH0_CLIENT_ID=<qa client id> \
SHELL_ORIGIN=https://spike-shell.qa.testglobal.net:8443 APP_ORIGIN=https://spike-app.qa.testglobal.net:8443 \
TLS_CERT=packages/frame/prototype-silent-sign-in/spike.pem TLS_KEY=packages/frame/prototype-silent-sign-in/spike-key.pem \
node packages/frame/prototype-silent-sign-in/server.mjs
```

The control run: the same command with `AUTH0_DOMAIN=<qa tenant>.<region>.auth0.com`. Without the custom domain, expect `login_required` in Safari and Firefox.

The `localhost` run:

```sh
AUTH0_DOMAIN=<dev tenant>.<region>.auth0.com AUTH0_CLIENT_ID=<dev client id> \
SHELL_ORIGIN=http://localhost:5173 APP_ORIGIN=http://localhost:5174 \
node packages/frame/prototype-silent-sign-in/server.mjs
```

## In each browser (Chrome, Safari, Firefox; not private windows)

1. Open the Shell URL. The frame tries silent sign-in at once, so before you've signed in, expect `login_required`.
2. Click **1. Sign in top-level**, sign in as the test User, and come back to the Shell's callback (it should show `CODE`). Then click **Back**.
3. The frame reruns silent sign-in. Record its verdict (`CODE` or the error), as shown in the frame and under "Last result posted from the frame".
4. **Safari only:** open Web Inspector → Storage → Cookies → `poc-auth.qa.testglobal.net` and record the `auth0` cookie's expiry. The 7-day CNAME cap would show as an expiry about 7 days out, against the tenant's configured session lifetime.
5. Click **Sign out of Auth0** before you switch browsers or runs.

For the `localhost` run, record whether step 2 (top-level) or step 3 (framed) comes back with `consent_required`.

## Results

| Run               | Chrome | Safari | Firefox |
| ----------------- | ------ | ------ | ------- |
| Custom domain     |        |        |         |
| `*.auth0.com`     |        |        |         |
| `localhost`       |        |        |         |
| Safari cookie TTL | –      |        | –       |
