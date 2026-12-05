# @poc/service

Service, where an Administrator keeps the platform and its Apps running: a React Router App (framework mode) rendered on the server, set up like Worker. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). For now it shows only a "Service" heading.

## Wiring

- `app/root.tsx`'s middleware is `isolationMiddleware()`, `auth.middleware`, then `frameMiddleware(frame)`: Isolation, then sign-in, then framing, as in the other Apps.
- `app/routes.ts` has the one page, `/`, beside sign-in's `/auth/*` and a catch-all not-found route. The catch-all makes React Router run the root middleware and loader for unknown paths, so they get the Bridge or `frame-ancestors` like any page.
- It signs in as its own Auth0 client, linked as `ServiceAuth` (`infra/auth.ts`). Its hostname label is `service` and its dev port 5178 (`infra/domain.ts`). `npm run dev:isolated -w @poc/service` runs it in Isolation ([docs/development.md](../../docs/development.md)).

## Things the code won't tell you

- **Only Administrators see Service**, through its `role: "administrator"` in `@poc/chrome`'s App registry: the Shell leaves it out of a User's navigation and answers 404 at its Shell URLs. Granting or removing the role takes effect at each package's next sign-in (ADR 0004).
- **Service checks the role itself too**, as its Session and the Shell's can disagree: the root loader asks `canSee` on Service's registry entry, and the root renders `@poc/chrome`'s "Not permitted" panel in place of any page for a User who isn't an Administrator. It keeps the frame wiring, so the Location reports and the theme still work, and leaves out `<Meta />`, so the panel's title is the page's.
- **No SST name may contain `admin`**: SST names IAM roles after components, and the AWS accounts deny those names (`infra/access.ts`).
- **`typecheck` runs `react-router typegen` first.**
- **Unit tests cover the root and its pages**, as Worker's do: `app/root.test.tsx` renders the root route around the page for an Administrator and for anyone else. The adapters' are in `@poc/frame` and `@poc/auth`, and e2e covers the rest.
