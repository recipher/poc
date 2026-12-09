# Each package signs in as its own Auth0 client, and framed Apps sign in silently

The **Shell** and every **App** are each their own Auth0 application, with their own `/auth/*` routes and their own Session cookie on their own origin. They share one **Session** because Auth0's session cookie lives on a custom domain under `testglobal.net`, so it's same-site with every package and first-party inside the Shell's frame. Each package's server learns the **User** (`sub`, name, email) from its own ID token. The Shell never vouches for the User to an App, and nothing about the User crosses `@poc/frame`.

Sign-in starts top-level: the Shell before it frames any App, and an App before it serves its **Bridge**. A framed App only signs in silently, by redirecting its own frame through Auth0's `/authorize?prompt=none` to its own callback. Auth0's login page can't be framed, and a frame can't navigate the top window without a user gesture. So when silent sign-in fails, the App asks its parent to sign in for it. The Shell sends the top window to that App's own `/auth/login`, returning to the **Shell URL**. A **Bridged Shell** passes the request up to the Bridge, which signs in on the **Own URL**. Signing in as the App's own client, rather than the Shell's, also clears Auth0's per-client consent. If the frame fails again straight after that, it shows a `target="_top"` sign-in button instead of redirecting a second time.

`/auth/*` is exempt from both the sign-in requirement and the Bridge, so a top-level return to an App's callback isn't served a Bridge. The auth middleware runs before `frameMiddleware`. The shared code lives in `@poc/auth`. The one message an App sends to ask its parent to sign in is part of the Shell–App protocol, so it lives in `@poc/frame`.

## Considered Options

- **One Auth0 application shared by all packages**: simpler in `infra/`, but every package would hold the same client secret, and Auth0 couldn't tell which package signed in.
- **The Shell holds the Session and hands the User to the Apps** (over `@poc/frame` or a handoff endpoint): this would make the Shell an identity provider the Apps must trust, and a Bridge has no Shell above it when it first loads. Silent sign-in in the frame makes it unnecessary.
- **Auth0 on `<tenant>.auth0.com`**: its cookie is cross-site from the frame. Safari blocks it, and Firefox may partition it, so silent sign-in would work reliably only in Chrome.
- **A shared parent-domain cookie**: the `qa.testglobal.net` zone is shared with other teams.

## Consequences

- Each App must allow the Shell's origin as a sign-in `returnTo`, as well as its own.
- A Bridged Shell's own silent sign-in can fail too, and in dev it always does. Its request to the Bridge says so, and the Bridge then signs in top-level as the Shell's client instead of the App's. So the Shell must allow each App's origin as a `returnTo`, so that it can return to the Own URL.
- The server never sees the URL fragment, so sign-in can't pass it on. Silent sign-in keeps it anyway, because the browser does: a redirect with no fragment of its own inherits the request's, through each hop to Auth0 and back. That holds only if the frame's first address has the fragment, so the Shell puts the **Shell URL**'s fragment there rather than sending the frame to it afterwards. Top-level sign-in keeps it too.
- On `localhost`, Auth0 never completes a silent sign-in in a frame, so dev depends on the top-level fallback.
- _Superseded by [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) and [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md): FGA decides what a User may see and do, and the ID token carries no roles claim. Kept as written:_ The ID token also carries the User's roles: a post-login Action adds a namespaced claim for every client, so each package still learns about the User only from its own token. The Shell uses this to leave out an App the User has no role for, such as Access for anyone who isn't an **Administrator**. It hides the App's navigation entry and answers 404 at its Shell URLs. The App checks the role itself too, because its Session and the Shell's can disagree. Granting or removing a role takes effect at each package's next sign-in.
- An **External App** declares its own Auth0 client in its own SST app, as `infra/auth.ts` declares a Platform App's, and reads the Shell's client id from SSM ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).
