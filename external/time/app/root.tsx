import {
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
import { appLabel, appSlugs } from "@poc/chrome/apps";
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
import { StatusPage } from "@poc/chrome/components/status-page";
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
import {
  createEntitlementsData,
  entitlementsDataContext,
} from "./data/entitlements.server";
import { createHomeData, homeDataContext } from "./data/home.server";
import {
  createPoliciesData,
  policiesDataContext,
} from "./data/policies.server";
import { createTimeOffData, timeOffDataContext } from "./data/time-off.server";
import {
  createTimesheetData,
  timesheetDataContext,
} from "./data/timesheet.server";
import { createTimeData, timeDataContext } from "./data/workers.server";
import {
  createWorkingPatternsData,
  workingPatternsDataContext,
} from "./data/working-patterns.server";
import { home } from "./home/home.server";
import { auth } from "./lib/auth.server";
import { timeDb } from "./lib/db.server";
import { fgaContext, timeAsker } from "./lib/fga.server";
import { publisher } from "./lib/publisher.server";
import { slug } from "./lib/slug";
import { todayContext, todayOf } from "./lib/today.server";
import { tools } from "./tools/endpoints.server";

/** Why a User FGA refuses is turned away: Worker's, whose viewers Time's are (ADR 0065). */
const notPermittedReason = "There are no workers here for you to see.";

/** How Time is framed: at `/time/*` in the Shell. */
const frame = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};

export const middleware: Route.MiddlewareFunction[] = [
  // Under Maintenance (ADR 0048), every request gets the maintenance page,
  // before anything else runs, Isolation's redirect included. A tool
  // endpoint, and `/home`, gets a marked 503 in place of the page.
  home.maintenance(tools.maintenance(auth.maintenanceMiddleware)),
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs but these: at
  // the top level before the bridge is served, silently when framed. A tool
  // endpoint takes the credential in place of sign-in, and no Session (ADR
  // 0091): the middleware below serves its User as they would a page's. So
  // does `/home`, which takes Home's credential alone (ADR 0107).
  home.signIn(tools.signIn(auth.middleware)),
  // Loaders reach Time's database only through its data: its Copies,
  // which only read, and its Types and Policies, written as the User, a
  // Type's writes announcing it on the platform's Bus (ADR 0044).
  withUser((_, context) =>
    context.set(timeDataContext, createTimeData(timeDb())),
  ),
  withUser((user, context) =>
    context.set(
      policiesDataContext,
      createPoliciesData(timeDb(), user, publisher),
    ),
  ),
  // Entitlements, and the Adjustments made there as the User, never
  // announced.
  withUser((user, context) =>
    context.set(
      entitlementsDataContext,
      createEntitlementsData(timeDb(), user, publisher),
    ),
  ),
  // Time off, written as the User, each write announcing it.
  withUser((user, context) =>
    context.set(
      timeOffDataContext,
      createTimeOffData(timeDb(), user, publisher),
    ),
  ),
  // Timesheets, saved as the User, each real save announcing the day.
  withUser((user, context) =>
    context.set(
      timesheetDataContext,
      createTimesheetData(timeDb(), user, publisher),
    ),
  ),
  // What `/home` alone reads.
  withUser((_, context) =>
    context.set(homeDataContext, createHomeData(timeDb())),
  ),
  // Working patterns, changed as the User, each Recount announcing the
  // Time off it changes.
  withUser((user, context) =>
    context.set(
      workingPatternsDataContext,
      createWorkingPatternsData(timeDb(), user, publisher),
    ),
  ),
  // Today, read once a request: the clock's day in UTC, or `TIME_TODAY`
  // on a dev server.
  (({ context }) => {
    context.set(todayContext, todayOf());
  }) satisfies Route.MiddlewareFunction,
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036).
  withUser((user, context) => context.set(fgaContext, timeAsker(user.email))),
  // Loaded at the top level, Time shows itself inside the Shell; framed,
  // it lets only the Shell and its own bridge frame it. In Isolation there's
  // no Shell or bridge.
  frameMiddleware(frame),
  // Only a User FGA says may view Time, the Users who may view Worker (ADR
  // 0065), gets any loader or action run (ADR 0036), asked live: the Shell
  // hides Time from the rest, but a
  // framed page, its data or its actions can be asked for by its own
  // address. Anyone else gets Not permitted, and FGA's silence a 503, never
  // a "no", each carrying the root's data for the error boundary. Last, so
  // a top-level load still gets the Bridge and every answer the frame's
  // headers. A tool endpoint asks the tool gate in its place, and `/home`
  // asks FGA only of what it reads.
  home.gate(tools.gate(appGate(slug, rootData))),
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
    // banners for the suite's Planned Maintenance and Time's own (ADR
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

export function loader(args: Route.LoaderArgs) {
  return rootData(args);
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
  // The App gate's refusal carries it too. Undefined if the root loader
  // itself failed.
  const isolation = useRootData<typeof rootData>()?.isolation;

  // Not permitted, a User sees the panel in place of any page, a path
  // Time has no page for included. The rest still get the frame wiring
  // above, so the Shell hears from the frame and its theme still applies.
  if (isNotPermitted(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <NotPermitted app="Time" reason={notPermittedReason} />
      </ChromeInIsolation>
    );
  }

  // FGA didn't answer, so Time can't tell whether the User may see it.
  if (isFgaUnavailable(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <FgaUnavailable />
      </ChromeInIsolation>
    );
  }

  return (
    <ChromeInIsolation slug={slug} isolation={isolation}>
      <StatusPage
        error={error}
        app={appLabel(slug)}
        dev={import.meta.env.DEV}
      />
    </ChromeInIsolation>
  );
}

/** In place of any page while FGA doesn't answer: never Not permitted. */
function FgaUnavailable() {
  const { revalidate, state } = useRevalidator();
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Time couldn’t check your access</title>
      <h1>Time couldn’t check your access</h1>
      <p>
        FGA, which decides who can use Time, didn’t answer. Try again in a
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
