# The Shell–App contract has a framework-neutral core, with an adapter per framework

`@poc/frame` and `@poc/auth` were written as React Router middleware, loaders and hooks. Access is a Next.js App ([0008](./0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md)), so the contract now lives in a framework-neutral core:

- **Server:** functions from a `Request` to a `Response`, or to the headers to add to one. These cover the Bridge, `frame-ancestors`, Isolation's redirect and header, the sign-in requirement, and the `/auth/*` handler.
- **Browser:** plain React hooks that take the current Location as an argument instead of reading it from a router.

Each framework gets a thin adapter, which is the only part its Apps import: `react-router` and `react-router.server` (which replace the old `app`, `app.server`, `server` and `revalidate` entries), and `next` and `next.server`. The core sits under `core/*`, and no App imports it directly. The Shell's side (`receive`, `shell`) already depended on no router, and it keeps its paths. The core's tests cover the behaviour once for both frameworks. Each adapter's tests cover only how it plugs the core in: React Router's middleware and context, and Next's proxy, request headers and route handlers.

## Considered Options

- **A Next.js copy of the contract, written inside Access**: no changes to the shared packages, but the Bridge, CSP, Isolation and sign-in rules would exist twice and drift apart. The contract is exactly what has to stay the same in every App.
- **Keep the old entry paths for React Router and add Next's beside them**: less churn in the Shell and the three Apps, but then one framework's adapter would look like the package itself.
