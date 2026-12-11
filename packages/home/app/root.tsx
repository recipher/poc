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
import { appSlugs } from "@poc/chrome/apps";
import {
  ChromeInIsolation,
  isolationData,
} from "@poc/chrome/components/isolated-layout";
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
import { fgaContext, visibleAppsOf } from "@poc/fga/react-router.server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import {
  createDashboardData,
  dashboardDataContext,
} from "./data/dashboard.server";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { homeDb } from "./lib/db.server";

/** This app's slug in the shell, and its own entry in the navigation. */
const slug = "home";

/** How this app is framed: at `/home/*` in the shell. */
const frame = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};

export const middleware: Route.MiddlewareFunction[] = [
  // Under Maintenance (ADR 0048), every request gets the maintenance page,
  // before anything else runs, Isolation's redirect included.
  auth.maintenanceMiddleware,
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs but these: at
  // the top level before the bridge is served, silently when framed.
  auth.middleware,
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) => context.set(fgaContext, fga.asker(user.email))),
  // Home's data for the request, read as its User.
  withUser((user, context) =>
    context.set(dashboardDataContext, createDashboardData(homeDb(), user)),
  ),
  // Loaded at the top level, the app shows itself inside the shell; framed,
  // it lets only the shell and its own bridge frame it. In Isolation there's
  // no shell or bridge.
  frameMiddleware(frame),
];

// The SVG follows the colour scheme; browsers without SVG favicons fall back to the ICO.
export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const user = useRouteLoaderData<typeof loader>("root")?.user.name;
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

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = getUser(context);
  return {
    ...frameLoader(frame),
    user,
    // In Isolation, the navigation and header the shell would draw (ADR
    // 0006), with the Apps the User sees, and the banners for the suite's
    // Planned Maintenance and Home's own (ADR 0054), which in Shell mode the
    // Shell shows.
    isolation: isolated()
      ? isolationData(
          request,
          user,
          await visibleAppsOf(context),
          getImpersonation(context),
          await auth.maintenance.plannedFor(slug),
        )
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
    <ChromeInIsolation slug={slug} isolation={loaderData.isolation}>
      <Outlet />
    </ChromeInIsolation>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();
  useShellTheme(chooseTheme);
  // Undefined if the root loader itself failed.
  const isolation = useRouteLoaderData<typeof loader>("root")?.isolation;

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
