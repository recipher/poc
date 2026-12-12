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
import { isFgaUnavailable } from "@poc/chrome/components/fga-unavailable";
import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { appsVisibleTo } from "@poc/fga";
import { appGate } from "@poc/fga/react-router.server";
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

import type { Route } from "./+types/root";
import { Button } from "@poc/ui/components/button";
import "@poc/ui/globals.css";
import { LicenceError } from "./components/licence-error";
import { Toasts } from "./components/toasts";
import {
  createHolidaysData,
  holidaysDataContext,
} from "./data/holidays.server";
import { auth } from "./lib/auth.server";
import { holidaysDb } from "./lib/db.server";
import { publisher } from "./lib/publisher.server";
import { fgaContext, holidaysAsker } from "./lib/fga.server";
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
  // Under Maintenance (ADR 0048), every request gets the maintenance page,
  // before anything else runs, Isolation's redirect included.
  auth.maintenanceMiddleware,
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs but these: at
  // the top level before the bridge is served, silently when framed.
  auth.middleware,
  // Holidays' data for the request, read and written as its User, its
  // writes publishing their Country-years to the platform's Bus.
  withUser((user, context) =>
    context.set(
      holidaysDataContext,
      createHolidaysData(holidaysDb(), user, { launch: launchSync, publisher }),
    ),
  ),
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) =>
    context.set(fgaContext, holidaysAsker(user.email)),
  ),
  // Loaded at the top level, Holidays shows itself inside the Shell; framed,
  // it lets only the Shell and its own bridge frame it. In Isolation there's
  // no Shell or bridge.
  frameMiddleware(frame),
  // Only a User FGA says may view Holidays gets any loader or action run
  // (ADR 0036), asked live: the Shell hides Holidays from the rest, but a
  // framed page, its data or its actions can be asked for by its own
  // address. Anyone else gets Not permitted, and FGA's silence a 503, never
  // a "no", each carrying the root's data for the error boundary. Last, so
  // a top-level load still gets the Bridge and every answer the frame's
  // headers.
  appGate(slug, rootData),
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

/**
 * What the root gives its `Layout` and error boundary, which the App gate
 * also refuses with, so they have it when no loader ran: read it with
 * `useRootData`.
 */
async function rootData({
  request,
  context,
}: Pick<Route.LoaderArgs, "request" | "context">) {
  const user = getUser(context);
  return {
    ...frameLoader(frame),
    user,
    // In Isolation, the navigation and header the Shell would draw (ADR
    // 0006), with the Apps FGA says the User sees (ADR 0036), and the
    // banners for the suite's Planned Maintenance and Holidays' own (ADR
    // 0054), which in Shell mode the Shell shows.
    isolation: isolated()
      ? isolationData(
          request,
          user,
          await appsVisibleTo(context.get(fgaContext)),
          getImpersonation(context),
          await auth.maintenance.plannedFor(slug),
        )
      : undefined,
  };
}

export async function loader(args: Route.LoaderArgs) {
  return {
    ...(await rootData(args)),
    // HolidayAPI stopped the last Sync: shown across the top of every page.
    licenceError: await args.context.get(holidaysDataContext).licenceError(),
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
        {loaderData.licenceError && (
          <LicenceError error={loaderData.licenceError} />
        )}
        <Outlet />
      </ChromeInIsolation>
      {/* Each page's save shows its own toast here, in Holidays' frame. */}
      <Toasts />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();
  useShellTheme(chooseTheme);
  // The App gate's refusal carries it too. Undefined if the root loader
  // itself failed.
  const isolation = useRootData<typeof rootData>()?.isolation;

  // Not permitted, a User sees the panel in place of any page, a path
  // Holidays has no page for included. The rest still get the frame wiring
  // above, so the Shell hears from the frame and its theme still applies.
  if (isNotPermitted(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <NotPermitted app="Holidays" />
      </ChromeInIsolation>
    );
  }

  let message = "Oops!";
  let details = "An unexpected error occurred.";
  let stack: string | undefined;

  // FGA didn't answer, so Holidays can't tell whether the User may see it.
  if (isFgaUnavailable(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <FgaUnavailable />
      </ChromeInIsolation>
    );
  }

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

/** In place of any page while FGA doesn't answer: never Not permitted. */
function FgaUnavailable() {
  const { revalidate, state } = useRevalidator();
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Holidays couldn’t check your access</title>
      <h1>Holidays couldn’t check your access</h1>
      <p>
        FGA, which decides who can use Holidays, didn’t answer. Try again in a
        moment.
      </p>
      <Button
        className="mt-4"
        disabled={state === "loading"}
        onClick={() => void revalidate()}
      >
        Try again
      </Button>
    </main>
  );
}
