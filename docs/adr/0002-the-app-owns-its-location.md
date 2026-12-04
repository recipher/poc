# The App owns its Location, and has an Own URL through a Bridge

An **App** decides its own **Location** and sends a **Location report** to the **Shell**, which follows it in its own URL and title. The Shell never drives an App's navigation beyond choosing which App and starting path to frame. Every Location therefore has two equal addresses: the **Shell URL** (`/worker/jobs/42` on the Shell) and the **Own URL** (`/jobs/42` on the App's origin). Neither one is canonical, so a link copied from either address bar has to open the same page.

To make the Own URL work, an App that gets a top-level load (`Sec-Fetch-Dest: document`) answers with a **Bridge** instead of its page. The Bridge frames the Shell at `/<app>/...?_shell=bridge`, and the Shell frames the App again. The Shell passes the App's Location reports up to the Bridge, which updates its own address bar. A **Bridged Shell**'s navigation links to the Shell URLs with `target="_top"`, leaving the Bridge, so moving between Apps always lands on the Shell. (An earlier version linked to the other Apps' Own URLs, keeping the user on Own URLs once they started there; the Shell's navigation is now the same wherever it runs.)

## Considered Options

- **Shell URL only, with Own URLs redirecting to it**: simpler, but it would make the Shell's domain the only real address, and the Apps' domains would be useless on their own.
- **The Shell drives navigation**: the Shell can't see inside a cross-origin frame (see [0001](./0001-compose-apps-with-cross-origin-iframes.md)), so it can't know the App's real Location.

## Consequences

The Bridge is decided in middleware, so it has to run for every path. That's why each App has a catch-all `*` route that throws a 404 instead of letting unknown paths fall through: the 404 is then shown inside the Shell like any other page.
