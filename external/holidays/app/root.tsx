import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import { useRevalidateOnVisible } from "@poc/auth/react-router";
import {
  getImpersonation,
  getUser,
  withUser,
} from "@poc/auth/react-router.server";
import { appSlugs, canUse } from "@poc/chrome/apps";
import {
  ChromeInIsolation,
  isolationData,
} from "@poc/chrome/components/isolated-layout";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { chooseTheme } from "@poc/chrome/theme";
import {
  BridgeFallback,
  useShellReport,
  useShellTheme,
} from "@poc/frame/react-router";
import {
  frameLoader,
  frameMiddleware,
  isolationMiddleware,
} from "@poc/frame/react-router.server";
import { isolated } from "@poc/frame/isolation.server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { LicenceError } from "./components/licence-error";
import { Toasts } from "./components/toasts";
import {
  createHolidaysData,
  holidaysDataContext,
} from "./data/holidays.server";
import { auth } from "./lib/auth.server";
import { holidaysDb } from "./lib/db.server";
import { launchSync } from "./sync/launch.server";

/**
 * Holidays' slug in the Shell, and its own entry in the navigation. It's an
 * External App, admitted into `@poc/chrome`'s `apps` (ADR 0023).
 */
const slug = "holidays";

/** How Holidays is framed: at `/holidays/*` in the Shell. */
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
  // Holidays' data for the request, read and written as its User.
  withUser((user, context) =>
    context.set(
      holidaysDataContext,
      createHolidaysData(holidaysDb(), user, { launch: launchSync }),
    ),
  ),
  // Loaded at the top level, Holidays shows itself inside the Shell; framed,
  // it lets only the Shell and its own bridge frame it. In Isolation there's
  // no Shell or bridge.
  frameMiddleware(frame),
];

// The SVG follows the colour scheme; browsers without SVG favicons fall back to the ICO.
export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export function Layout({ children }: { children: React.ReactNode }) {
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
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = getUser(context);
  // Only an Administrator sees a page (ADR 0004): the Shell hides Holidays
  // from the rest, but their Session for it and the Shell's can disagree.
  const permitted = canUse(slug, user.roles);
  return {
    ...frameLoader(frame),
    user,
    permitted,
    // HolidayAPI stopped the last Sync: shown across the top of every page.
    licenceError: permitted
      ? await context.get(holidaysDataContext).licenceError()
      : undefined,
    // In Isolation, the navigation and header the Shell would draw (ADR 0006).
    isolation: isolated()
      ? isolationData(request, user, getImpersonation(context))
      : undefined,
  };
}

export default function App({ loaderData }: Route.ComponentProps) {
  useShellReport();
  // Framed, show the Shell's theme (ADR 0007).
  useShellTheme(chooseTheme);
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return (
    <>
      <ChromeInIsolation slug={slug} isolation={loaderData.isolation}>
        {/* The rest still get the frame wiring above, so the Shell hears
            from the frame and its theme still applies. */}
        {loaderData.permitted ? (
          <>
            {loaderData.licenceError && (
              <LicenceError error={loaderData.licenceError} />
            )}
            <Outlet />
          </>
        ) : (
          <NotPermitted app="Holidays" />
        )}
      </ChromeInIsolation>
      {/* Each page's save shows its own toast here, in Holidays' frame. */}
      <Toasts />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();
  useShellTheme(chooseTheme);
  // Undefined if the root loader itself failed.
  const root = useRouteLoaderData<typeof loader>("root");
  const isolation = root?.isolation;

  // Not permitted, a User sees the panel in place of any page, a path
  // Holidays has no page for included.
  if (root?.permitted === false) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <NotPermitted app="Holidays" />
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
