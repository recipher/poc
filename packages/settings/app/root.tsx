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
import { notificationsSettingsFor } from "@poc/notifications/server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { Toasts } from "./components/toasts";
import {
  createSettingsData,
  settingsDataContext,
} from "./data/settings.server";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { settingsAuthentication } from "./lib/authentication.server";
import { settingsDb } from "./lib/db.server";
import {
  novuEnvironment,
  sendsEmail,
  sharesDevTenant,
} from "./lib/email-change.server";
import { management } from "./lib/management.server";
import { settingsPublisher } from "./lib/publisher.server";
import { revalidateUnlessSessionEnded } from "./lib/session-ended";

/**
 * This App's slug in the Shell. Reached from the user menu, it has no
 * entry in the sidebar.
 */
const slug = "settings";

/** How this App is framed: at `/settings/*` in the Shell. */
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
  // the top level before the Bridge is served, silently when framed.
  auth.middleware,
  // Settings' data for the request, as its effective User: the Impersonated
  // User during an Impersonation, whose sign-in it then won't change.
  withUser((user, context) =>
    context.set(
      settingsDataContext,
      createSettingsData({
        user,
        db: settingsDb(),
        authentication: settingsAuthentication(),
        now: () => new Date(),
        impersonating: getImpersonation(context).impersonator !== undefined,
        management,
        sharesDevTenant: sharesDevTenant(user.email),
        novu: novuEnvironment(),
        sendsEmail: sendsEmail(),
        shellUrl: process.env.SHELL_URL,
        publisher: settingsPublisher,
      }),
    ),
  ),
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) => context.set(fgaContext, fga.asker(user.email))),
  // Loaded at the top level, the App shows itself inside the Shell; framed,
  // it lets only the Shell and its own Bridge frame it. In Isolation there's
  // no Shell or Bridge.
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

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = getUser(context);
  // The gated Apps the User sees (ADR 0036): the Notifications tab's rows,
  // and Isolation's sidebar. FGA's silence leaves none, never breaking the
  // page.
  const visibleApps = await visibleAppsOf(context);
  return {
    ...frameLoader(frame),
    user,
    visibleApps,
    // What opens the effective User's Notification preferences in the
    // browser, as the Inbox's layout makes it: none without Novu.
    notifications: notificationsSettingsFor(user.email),
    // Whether the stage sends email, for the Notifications tab's Email
    // column: off until infra lists it (`infra/novu.ts`' `emailStages`).
    sendsEmail: sendsEmail(),
    // Where the window on top goes once an Email change ends the Session:
    // Auth0's sign-out, as the Shell's client, or its own in Isolation.
    signOutUrl: auth.signOutUrl,
    // In Isolation, the navigation and header the Shell would draw (ADR
    // 0006), and the banners for the suite's Planned Maintenance and
    // Settings' own (ADR 0054), which in Shell mode the Shell shows.
    isolation: isolated()
      ? isolationData(
          request,
          user,
          visibleApps,
          getImpersonation(context),
          await auth.maintenance.plannedFor(slug),
        )
      : undefined,
  };
}

/** Not once an Email change ends the Session. */
export const shouldRevalidate = revalidateUnlessSessionEnded;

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
