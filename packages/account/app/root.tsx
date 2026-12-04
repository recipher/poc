import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import { useRevalidateOnVisible } from "@poc/auth/revalidate";
import { getUser } from "@poc/auth/server";
import { IsolatedLayout } from "@poc/chrome/components/isolated-layout";
import { readSidebarOpen } from "@poc/chrome/sidebar-state";
import { BridgeFallback, useShellReport } from "@poc/frame/app";
import {
  frameLoader,
  frameMiddleware,
  isolationMiddleware,
} from "@poc/frame/app.server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { auth } from "./lib/auth.server";

/** This app's slug in the shell, and its own entry in the navigation. */
const slug = "account";

/** How this app is framed: at `/account/*` in the shell. */
const frame = { slug, signOutUrl: auth.signOutUrl };

export const middleware: Route.MiddlewareFunction[] = [
  // In Isolation, nothing may frame any response, sign-in's own included.
  isolationMiddleware(frame),
  // Every page requires sign-in, before anything else runs: at the top level
  // before the bridge is served, silently when framed.
  auth.middleware,
  // Loaded at the top level, the app shows itself inside the shell; framed,
  // it lets only the shell and its own bridge frame it. In Isolation there's
  // no shell or bridge.
  frameMiddleware(frame),
];

export function Layout({ children }: { children: React.ReactNode }) {
  const user = useRouteLoaderData<typeof loader>("root")?.user.name;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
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

export function loader({ request, context }: Route.LoaderArgs) {
  return {
    ...frameLoader(frame),
    user: getUser(context),
    sidebarOpen: readSidebarOpen(request.headers.get("Cookie")),
  };
}

/**
 * In Isolation, the navigation and header the shell would draw, around the
 * page (ADR 0006). Inside the shell, or without the root's data (its loader
 * failed), just the page.
 */
function Chrome({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  if (!data?.isolated) return children;
  return (
    <IsolatedLayout
      // Not `frame.slug`: `frame` reads the server-only `auth`.
      slug={slug}
      sidebarOpen={data.sidebarOpen}
      user={data.user}
    >
      {children}
    </IsolatedLayout>
  );
}

export default function App() {
  useShellReport();
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return (
    <Chrome>
      <Outlet />
    </Chrome>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useShellReport();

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
    <Chrome>
      <main className="container mx-auto p-4 pt-16">
        <h1>{message}</h1>
        <p>{details}</p>
        {stack && (
          <pre className="w-full overflow-x-auto p-4">
            <code>{stack}</code>
          </pre>
        )}
      </main>
    </Chrome>
  );
}
