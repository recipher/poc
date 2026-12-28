import { Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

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
import {
  GateRefusal,
  isGateRefusal,
} from "@poc/chrome/components/gate-refusal";
import { appGate, visibleAppsOf } from "@poc/fga/react-router.server";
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
import "@poc/ui/globals.css";
import { createFilesData, filesDataContext } from "./data/files.server";
import { auth } from "./lib/auth.server";
import { filesChecks } from "./lib/checks.server";
import { filesDb, filesErasureDb } from "./lib/db.server";
import { fga, fgaContext, filesUserLister } from "./lib/fga.server";
import { home } from "./lib/home-endpoint.server";
import { logsRefusedDownloads } from "./lib/logs-refused-downloads.server";
import { publisher } from "./lib/publisher.server";
import { recordsUse } from "./lib/records-use.server";
import { slug } from "./lib/slug";
import { filesStorage, filesStored } from "./lib/storage.server";
import { tools } from "./tools/endpoints.server";

/** Why a User FGA refuses is turned away. */
const notPermittedReason = "You don’t have access to this in Files.";

/** How Files is framed: at `/files/*` in the Shell. */
const frame = {
  slug,
  signOutUrl: auth.signOutUrl,
  appSlugs,
};

export const middleware: Route.MiddlewareFunction[] = [
  // Under Maintenance (ADR 0048), every request gets the maintenance page,
  // before anything else runs, Isolation's redirect included. A tool
  // endpoint, and Home's (`/home`), gets a marked 503 in place of the page.
  home.maintenance(tools.maintenance(auth.maintenanceMiddleware)),
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(),
  // Every page requires sign-in, before anything else runs but these: at
  // the top level before the bridge is served, silently when framed. A tool
  // endpoint takes the credential in place of sign-in, and no Session (ADR
  // 0091): the middleware below serves its User as they would a page's. So
  // does `/home`, with Home's own credential (ADR 0107).
  home.signIn(tools.signIn(auth.middleware)),
  // Asks FGA as the request's User: the Impersonated one, while an
  // Impersonation runs (ADR 0036), through Files' own read-only client.
  withUser((user, context) => context.set(fgaContext, fga.asker(user.email))),
  // Loaders and actions reach Files' database and storage only through its
  // data, for the request's User, asking FGA through the asker above.
  withUser((user, context) =>
    context.set(
      filesDataContext,
      createFilesData(filesDb(), {
        user,
        asker: context.get(fgaContext),
        lister: filesUserLister,
        storage: filesStorage,
        stored: filesStored,
        checks: filesChecks,
        erasureDb: filesErasureDb,
        publisher,
      }),
    ),
  ),
  // Loaded at the top level, Files shows itself inside the Shell; framed,
  // it lets only the Shell and its own bridge frame it. In Isolation there's
  // no Shell or bridge.
  frameMiddleware(frame),
  // A file asked for by someone the gate below refuses is logged (ADR 0114).
  logsRefusedDownloads(),
  // Only a User FGA says may view Files gets any loader or action run (ADR
  // 0036), asked live: the Shell hides Files from the rest, but a framed
  // page, its data or its actions can be asked for by its own address.
  // Anyone else gets Not permitted, and FGA's silence a 503, never a "no",
  // each carrying the root's data for the error boundary. After the frame,
  // so a top-level load still gets the Bridge and every answer the frame's
  // headers. A tool endpoint asks the tool gate in its place, and
  // `/home` asks FGA only of what it counts.
  home.gate(tools.gate(appGate(slug, rootData))),
  // Keeps the name and email now of whoever the gate lets in (ADR 0117).
  recordsUse(),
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
    // banners for the suite's Planned Maintenance and Files' own (ADR
    // 0054), which in Shell mode the Shell shows.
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

  // Not permitted, or FGA's silence, a User sees the panel in place of any
  // page, a path Files has no page for included. The rest still get the
  // frame wiring above, so the Shell hears from the frame and its theme
  // still applies.
  if (isGateRefusal(error)) {
    return (
      <ChromeInIsolation slug={slug} isolation={isolation}>
        <GateRefusal error={error} app="Files" reason={notPermittedReason} />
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
