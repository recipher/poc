# Compose Apps with cross-origin iframes

Each **App** is its own React Router app, deployed to its own origin, and the **Shell** shows it in an iframe. We chose this so the Apps can be built, deployed and versioned independently, and so that a fault in one App's page stays in that App's frame. Everything the Apps share at runtime goes through `@poc/frame`'s `postMessage` protocol; they share code only at build time, through `@poc/ui`.

## Considered Options

- **One app with a route per area**: simplest, but every area deploys together.
- **Module federation**: one page, so no frames, but the Apps share a runtime and have to agree on React and router versions.
- **Reverse proxy under one domain**: one origin and one address bar, but the Apps' pages and assets would all have to live under path prefixes, and the Apps would lose the isolation that separate origins give them.

## Consequences

The Shell can't see inside an App, so anything it shows about one (the address, the title) has to be reported by that App. See [0002](./0002-the-app-owns-its-location.md).
