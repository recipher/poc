# How an App links to another App's Location

An **App** sometimes shows something another App owns: Home's Active workers figure, or a Worker's Account. A link there has to keep the **Shell** in charge of the address ([0002](./0002-the-app-owns-its-location.md)), and an App in a cross-origin frame ([0001](./0001-compose-apps-with-cross-origin-iframes.md)) can't navigate the Shell itself.

So a link to another App's **Location** points at the target's **Shell URL**, `<shellOrigin>/<slug><path>`, with `target="_top"`. The linking App writes the target's path itself, and builds the URL from the `shellOrigin` its root loader already has (`shellHref` in `@poc/frame/shell`). That `href` is what a middle-click, a Cmd-click or "open in new tab" opens, and it works from a Bridge too.

A plain click (the left button, no modifier keys, not already handled) while framed becomes a **Navigation request** instead: the App posts `{ type: "poc:navigate", slug, path, search, hash }` to the Shell, which shows the target without reloading.

- **The Shell checks it.** It accepts `poc:navigate` only from the frame's origin and window, as every message it takes from an App. It drops an unknown slug, and any path not starting with a single `/`, and builds the Shell URL itself with `shellPath`. The App never hands it a URL, so there's no open redirect.
- **An unframed Shell** calls React Router's `navigate`, as a sidebar click does: the address bar shows the Shell URL, the target's frame replaces the App's, and Back returns.
- **A Bridged Shell** passes the request up to its **Bridge**, which builds the Shell URL and assigns its own location, after checking, as the Shell does, that the slug is an App's (against the App slugs its App gives it when it serves the Bridge) and the path well formed, and that the URL stays on its Shell origin. The User leaves the Own URL for the Shell, as a sidebar click in a Bridged Shell does, so the Bridge doesn't keep showing the old App.
- **The Shell says it can.** It adds `navigate: true` to `poc:report-location`, and sends that again on each frame's first Location report, so an App loaded since the Shell mounted hears it. Until it hears the flag, an App follows the `href`. A Shell page from before this change, still open during a deploy, never sends it, so its Apps' links still work, with a full reload.
- **No Shell.** In **Isolation** an App has no Shell origin, so the link renders as `<a role="link" aria-disabled="true">` without `href`, as the sidebar's links do ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)).
- **No permission check.** A link to an App the User can't see lands on the Shell's not-found page, as typing its Shell URL would.

`ShellLink({ app, to, children, className, onOpen })` in `@poc/frame/react-router` does all this, and so does `@poc/frame/next`'s, which takes the Shell origin as a `shellOrigin` prop as that adapter's hooks do. Its framework-neutral part sits under `core/` ([0009](./0009-the-shell-app-contract-has-a-framework-neutral-core.md)). `onOpen` runs on every click that opens the link, such as the Inbox marking a Notification read: a plain click sends the Navigation request once it settles, or after a second at most; any other click doesn't wait.

## Considered Options

- **Link to the target's Own URL**: no message needed, but every click would load the target's Bridge, which frames the Shell again, a full reload of both, and leave the User on Own URLs.
- **Only the Navigation request, no `href`**: a new tab or a copied link would have nowhere to go, and a Shell from before the change would ignore the click.
- **The App sends a whole URL**: simpler for the Shell, but the Shell would have to trust where an App sends the top window.

## Consequences

The linking App writes the target App's paths, so a target that moves a Location breaks the links to it, as it would break a bookmark. A plain click made before the App hears the Shell's flag, such as just after the App loads, does a full `_top` navigation instead of an in-place one: slower, but it lands in the same place.
