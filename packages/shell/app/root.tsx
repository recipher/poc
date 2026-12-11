import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { useRevalidateOnVisible } from "@poc/auth/react-router";
import {
  getImpersonation,
  getUser,
  withUser,
} from "@poc/auth/react-router.server";
import { appSlugs } from "@poc/chrome/apps";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { readSidebarOpen } from "@poc/chrome/sidebar-state";
import { readTheme } from "@poc/chrome/theme";
import { fgaContext, visibleAppsOf } from "@poc/fga/react-router.server";
import { frameAncestors } from "@poc/frame/csp";
import { isBridged } from "@poc/frame/shell";

import { ShellLayout } from "./components/shell-layout";
import { appUrls, unmigratedHrefs } from "./lib/apps.server";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { pageViewsPath } from "./lib/page-views";
import { passSignedOutAt } from "./lib/page-views.server";
import { notificationsSettingsFor } from "@poc/notifications/server";

export const middleware: Route.MiddlewareFunction[] = [
  // Only the shell itself and the apps' bridges may frame the shell. Outside
  // sign-in, so it covers sign-in's own responses too; it only adds a header.
  async (_, next) => {
    const response = await next();
    const origins = Object.values(appUrls()).map((url) => new URL(url).origin);
    response.headers.set(
      "Content-Security-Policy",
      frameAncestors(["'self'", ...origins]),
    );
    return response;
  },
  // Under the suite's Maintenance (ADR 0048), every request gets the
  // maintenance page, a beacon of Page views included, before sign-in. Only
  // the header above, which answers nothing, comes before it.
  auth.maintenanceMiddleware,
  // Every page requires sign-in, before anything else runs. A beacon of Page
  // views can't follow sign-in's redirect, so signed out it goes on to its
  // endpoint with no Session, which drops it (ADR 0037).
  passSignedOutAt(pageViewsPath, auth.middleware),
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036). A beacon of Page views may have no User,
  // and asks nothing.
  (args, next) =>
    args.url.pathname === pageViewsPath ? next() : askAsUser(args, next),
];

const askAsUser = withUser((user, context) =>
  context.set(fgaContext, fga.asker(user.email)),
);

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
  const cookie = request.headers.get("Cookie");
  const bridged = isBridged(request);
  const user = getUser(context);
  const maintenance = await auth.maintenance.apps();
  return {
    sidebarOpen: readSidebarOpen(cookie),
    theme: readTheme(cookie),
    // Framed by an app's Bridge, the sidebar leaves it for the Shell URLs
    // rather than switching apps inside this frame (ADR 0002).
    shellUrl: bridged ? process.env.SHELL_URL : undefined,
    // And switching back from an Impersonation returns the top window to the
    // Own URL the Bridge shows (ADR 0015).
    appUrls: bridged ? appUrls() : undefined,
    // The Impersonated User, while impersonating (ADR 0015).
    user,
    // The gated Apps they see, for the sidebar (ADR 0036): `"unavailable"`
    // when FGA doesn't answer, leaving Home, Inbox and Settings.
    visibleApps: await visibleAppsOf(context),
    impersonation: getImpersonation(context),
    // The bell's: the effective User's Notifications, or none.
    notifications: notificationsSettingsFor(user.email),
    // The Unmigrated Applications' addresses on this stage: the sidebar
    // leaves out any without one.
    unmigratedHrefs: unmigratedHrefs(),
    // The Apps under Maintenance (ADR 0048), which the sidebar marks. Only
    // Apps: the suite's entry shuts the Shell before it gets here.
    maintenance: appSlugs.filter((slug) => slug in maintenance),
    // What's planned (ADR 0054): the suite's announcement, which the banner
    // above the frame shows, and each App's. `now` is when this rendered,
    // which the banner's first render in the browser repeats.
    planned: await auth.maintenance.planned(),
    now: Date.now(),
  };
}

export default function App({ loaderData }: Route.ComponentProps) {
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return (
    <ShellLayout {...loaderData}>
      <Outlet />
    </ShellLayout>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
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
    <main className="container mx-auto p-4 pt-16">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full overflow-x-auto p-4">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
