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
import { BridgeFallback, useShellReport } from "@poc/frame/app";
import { frameLoader, frameMiddleware } from "@poc/frame/app.server";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";
import { auth } from "./lib/auth.server";

/** This app's path in the shell: `/account/*`. */
const slug = "account";

export const middleware: Route.MiddlewareFunction[] = [
  // Every page requires sign-in, before anything else runs: at the top level
  // before the bridge is served, silently when framed.
  auth.middleware,
  // Loaded at the top level, the app shows itself inside the shell; framed,
  // it lets only the shell and its own bridge frame it.
  frameMiddleware(slug, { signOutUrl: auth.signOutUrl }),
];

export function Layout({ children }: { children: React.ReactNode }) {
  const user = useRouteLoaderData<typeof loader>("root")?.user;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <BridgeFallback slug={slug} />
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

export function loader({ context }: Route.LoaderArgs) {
  return {
    ...frameLoader({ signOutUrl: auth.signOutUrl }),
    user: getUser(context).name,
  };
}

export default function App() {
  useShellReport();
  // Catches a Session signed out in another tab once this one is looked at.
  useRevalidateOnVisible();
  return <Outlet />;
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
