# An Isolated App runs without the Shell, and signs itself out

To work on one **App** locally without running the **Shell** and the other Apps, an App can run in **Isolation**: a dev server started with `POC_ISOLATED=1` (each App's `dev:isolated` script), honoured only in dev. An **Isolated App** draws the Shell's navigation and header itself, from the same components in `@poc/chrome`, with the User passed in as props; only its own entry in the navigation leads anywhere. It serves no **Bridge**, sends no **Location reports**, and refuses every framer, so the Shell can't frame it and show the chrome twice.

It signs in with the real Auth0 client and sign-out record from the developer's personal stage, through `sst shell --target <App>`, so sign-in and sign-out run the same code as under the Shell. With no Shell to sign out from, an Isolated App does it itself, as its own Auth0 client, returning to its own `/`. It still writes the `sid` to the sign-out record first, so every other package's cookie for that **Session** ends as usual (ADR 0005). Its Auth0 client allows that logout URL only on stages other than `qa`.

## Considered Options

- **Sign in at the e2e stub provider**: fully offline, but the App would run different sign-in settings from the ones it has under the Shell, and dev would have to start the stub and its certificate.
- **A fake User from the environment, with no sign-in**: simplest, but sign-out couldn't work and sign-in bugs would only show up under the Shell.
- **Log out as the Shell's client**: needs no infra change, but the Shell's client would have to allow every App's URL as a logout `returnTo`, on every stage.
