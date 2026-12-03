# PROTOTYPE: silent sign-in inside the Shell's frame

Throwaway spike for [Does silent sign-in work inside the Shell's frame in Chrome, Safari and Firefox?](https://github.com/recipher/poc/issues/9). It lives on the `prototype/silent-sign-in-in-frame` branch and is never merged.

`server.mjs` (Node, no dependencies) serves two hosts:

- **Shell** (`SHELL_ORIGIN`, top level): signs in at the top level and frames the App.
- **App** (`APP_ORIGIN/app`, in the frame): on load, it sends its own frame through `https://$AUTH0_DOMAIN/authorize?prompt=none&response_mode=query`. Its `/callback` shows `CODE` (Auth0 saw its session cookie in the frame) or the error (`login_required`, `consent_required`, …), and posts the result up to the Shell page.

There's no token exchange, so no client secret is needed.

## One-time setup (by hand: this is throwaway, not `infra/`)

Run the wizard. It walks you through each step and saves the values to `.env` here (gitignored):

```sh
packages/frame/prototype-silent-sign-in/setup-wizard.sh
```

It covers:

1. **Tools:** installs `mkcert` and `nss` (so Firefox trusts the certificates too).
2. **`qa` tenant:** creates the `poc-spike-silent-sign-in` Regular Web Application and a test User.
3. **`qa` tenant:** adds the custom domain `poc-auth.qa.testglobal.net` with Auth0-managed certificates. This needs a card on file.
   - When `infra/` comes to manage the custom domain, either import this one or delete it first.
4. **Route 53:** adds the CNAME record to the `qa.testglobal.net` zone, either through the AWS CLI (after a confirm) or by hand in the console.
5. **`qa` tenant:** waits for the record to resolve, then has you verify the custom domain.
6. **Dev tenant:** creates the same application for `localhost`.
7. **`/etc/hosts`:** points `spike-shell.qa.testglobal.net` and `spike-app.qa.testglobal.net` at `127.0.0.1`. This needs sudo.
8. **Certificates:** creates them with `mkcert`. HTTPS matters, because Chrome's same-site check includes the scheme.

It's safe to re-run: it offers the values it already saved.

## Run

```sh
packages/frame/prototype-silent-sign-in/run.sh custom     # qa tenant through the custom domain: the main question
packages/frame/prototype-silent-sign-in/run.sh control    # qa tenant on *.auth0.com: expect login_required in Safari and Firefox
packages/frame/prototype-silent-sign-in/run.sh localhost  # dev tenant on localhost:5173/5174
```

Open `https://spike-shell.qa.testglobal.net:8443/` (`http://localhost:5173/` for the `localhost` run).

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
| Custom domain     | CODE   |CODE    |CODE     |
| `*.auth0.com`     | CODE   |login_required|CODE     |
| `localhost`       | consent_required|login_required|consent_required|
| Safari cookie TTL | –      |no cookie| –       |
