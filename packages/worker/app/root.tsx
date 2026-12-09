import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRevalidator,
} from "react-router";

import { useRevalidateOnVisible } from "@poc/auth/react-router";
import {
  getImpersonation,
  getUser,
  withUser,
} from "@poc/auth/react-router.server";
import { appSlugs } from "@poc/chrome/apps";
import {
  ChromeInIsolation,
  isolationData,
} from "@poc/chrome/components/isolated-layout";
import {
  FgaUnavailable,
  isFgaUnavailable,
} from "@poc/chrome/components/fga-unavailable";
import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { chooseTheme } from "@poc/chrome/theme";
import {
  BridgeFallback,
  useRootData,
  useShellReport,
  useShellTheme,
} from "@poc/frame/react-router";
import {
  frameLoader,
  frameMiddleware,
  isolationMiddleware,
} from "@poc/frame/react-router.server";
import { isolated } from "@poc/frame/isolation.server";
import {
  appGate,
  fgaContext,
  visibleAppsOf,
} from "@poc/fga/react-router.server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { Toasts } from "./components/toasts";
import { createWorkerData, workerDataContext } from "./data/workers.server";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { workerDb } from "./lib/db.server";
import { workerWriter } from "./lib/fga-writer.server";
import { workerPublisher } from "./lib/publisher.server";

/** This app's slug in the shell, and its own entry in the navigation. */
const slug = "worker";

/** How this app is framed: at `/worker/*` in the shell. */
const frame = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};

export const middleware: Route.MiddlewareFunction[] = [
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs: at the top level
  // before the bridge is served, silently when framed.
  auth.middleware,
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) => context.set(fgaContext, fga.asker(user.email))),
  // Worker's data for the request, read and written as its User, publishing
  // its writes' Events to the Bus and their tuples to FGA.
  withUser((user, context) =>
    context.set(
      workerDataContext,
      createWorkerData(workerDb(), user, workerPublisher, workerWriter),
    ),
  ),
  // Loaded at the top level, the app shows itself inside the shell; framed,
  // it lets only the shell and its own bridge frame it. In Isolation there's
  // no shell or bridge.
  frameMiddleware(frame),
  // Only a User FGA says may view Worker gets any loader or action run (ADR
  // 0036): one who is a Worker, or Owns an Account. The Shell hides it from
  // the rest, but a page, its data or its actions can be asked for by
  // address. Anyone else gets Not permitted, and FGA's silence a 503, never
  // a "no", each carrying the root's data for the error boundary. Last, so
  // a top-level load still gets the Bridge and every answer the frame's
  // headers.
  appGate(slug, loader),
];

// The SVG follows the colour scheme; browsers without SVG favicons fall back to the ICO.
export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const user = useRootData<typeof loader>()?.user.name;
  return (
    // The theme script sets its class and color-scheme before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <ThemeScript />
        <BridgeFallback />
        <Meta />
        <Links />
      </head>
      <body>
        {/* Not shown: proves to e2e that this app's server knows the User. */}
        {user && (
          <p hidden data-testid="user">
            {user}
          </p>
        )}
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

/**
 * The root's data, which the App gate also refuses with, so the error
 * boundary has it when no loader ran: read it with `useRootData`.
 */
export async function loader({
  request,
  context,
}: Pick<Route.LoaderArgs, "request" | "context">) {
  const user = getUser(context);
  // In Isolation, the navigation and header the shell would draw (ADR
  // 0006), with the Apps the User sees.
  const isolation = isolated()
    ? isolationData(
        request,
        user,
        await visibleAppsOf(context),
        getImpersonation(context),
      )
    : undefined;
  return { ...frameLoader(frame), user, isolation };
}

/** Why a User who can't view Worker is turned away. */
const notPermittedReason =
  "You aren't a Worker and don't Own an Account, so there's nothing for you here.";

export default function App({ loaderData }: Route.ComponentProps) {
  useShellReport();
  // Framed, show the Shell's theme (ADR 0007).
  useShellTheme(chooseTheme);
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return (
    <>
      <ChromeInIsolation slug={slug} isolation={loaderData.isolation}>
        <Outlet />
      </ChromeInIsolation>
      {/* Each page's save shows its own toast here, in this App's frame. */}
      <Toasts />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();
  useShellTheme(chooseTheme);
  const { revalidate, state } = useRevalidator();
  // The App gate's refusal carries it too. Undefined if the root loader
  // itself failed.
  const isolation = useRootData<typeof loader>()?.isolation;

  // Not permitted, a User sees the panel in place of any page, a path Worker
  // has no page for included. The rest still get the frame wiring above, so
  // the Shell hears from the frame and its theme still applies.
  if (isNotPermitted(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <NotPermitted app="Worker" reason={notPermittedReason} />
      </ChromeInIsolation>
    );
  }

  // FGA didn't answer, so Worker can't tell whether the User may see it.
  if (isFgaUnavailable(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <FgaUnavailable
          app="Worker"
          onRetry={() => void revalidate()}
          retrying={state === "loading"}
        />
      </ChromeInIsolation>
    );
  }

  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <ChromeInIsolation slug={slug} isolation={isolation}>
      <main className="container mx-auto p-4 pt-16">
        <h1>{message}</h1>
        <p>{details}</p>
        {stack && (
          <pre className="w-full overflow-x-auto p-4">
            <code>{stack}</code>
          </pre>
        )}
      </main>
    </ChromeInIsolation>
  );
}
