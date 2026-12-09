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
import { createServiceData, serviceDataContext } from "./data/service.server";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { serviceDb } from "./lib/db.server";
import { management } from "./lib/management.server";

/** This App's slug in the Shell, and its own entry in the navigation. */
const slug = "service";

/** How this App is framed: at `/service/*` in the Shell. */
const frame = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};

export const middleware: Route.MiddlewareFunction[] = [
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs: at the top level
  // before the Bridge is served, silently when framed.
  auth.middleware,
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) => context.set(fgaContext, fga.asker(user.email))),
  // Service's data for the request, from its own database (ADR 0037), with
  // Users looked up through its own Management API client.
  withUser((_user, context) =>
    context.set(
      serviceDataContext,
      createServiceData(serviceDb(), { management }),
    ),
  ),
  // Loaded at the top level, the App shows itself inside the Shell; framed,
  // it lets only the Shell and its own Bridge frame it. In Isolation there's
  // no Shell or Bridge.
  frameMiddleware(frame),
  // Only a User FGA says may view Service, an Administrator, gets any loader
  // or action run (ADR 0036). The Shell hides Service from the rest, but a
  // page, its data or its actions can be asked for by address. Anyone else
  // gets Not permitted, and FGA's silence a 503, never a "no", each carrying
  // the root's data for the error boundary. Last, so a top-level load still
  // gets the Bridge and every answer the frame's headers.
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
        {/* Not permitted, the root's error boundary shows and no page's
            meta, so the panel's title is the page's. */}
        <Meta />
        <Links />
      </head>
      <body>
        {/* Not shown: proves to e2e that this App's server knows the User. */}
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
  // In Isolation, the navigation and header the Shell would draw (ADR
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

export default function App({ loaderData }: Route.ComponentProps) {
  useShellReport();
  // Framed, show the Shell's theme (ADR 0007).
  useShellTheme(chooseTheme);
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return (
    <ChromeInIsolation slug={slug} isolation={loaderData.isolation}>
      <Outlet />
    </ChromeInIsolation>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();
  useShellTheme(chooseTheme);
  const { revalidate, state } = useRevalidator();
  // The App gate's refusal carries it too. Undefined if the root loader
  // itself failed.
  const isolation = useRootData<typeof loader>()?.isolation;

  // Not permitted, a User sees the panel in place of any page, a path Service
  // has no page for included. The rest still get the frame wiring above, so
  // the Shell hears from the frame and its theme still applies.
  if (isNotPermitted(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <NotPermitted app="Service" />
      </ChromeInIsolation>
    );
  }

  // FGA didn't answer, so Service can't tell whether the User may see it.
  if (isFgaUnavailable(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <FgaUnavailable
          app="Service"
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
