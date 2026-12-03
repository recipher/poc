import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import { bridgeFallbackScript } from "@poc/frame/bridge";
import { shellMiddleware } from "@poc/frame/app.server";
import { platformOrigin } from "@poc/frame/platform.server";
import { useReportLocation } from "@poc/frame/report";

import type { Route } from "./+types/root";
import "@poc/ui/globals.css";

/** This app's path in the shell: `/account/*`. */
const slug = "account";

// Loaded at the top level, the app shows itself inside the shell; framed,
// it lets only the shell and its own bridge frame it.
export const middleware: Route.MiddlewareFunction[] = [shellMiddleware(slug)];

export function Layout({ children }: { children: React.ReactNode }) {
  const data = useRouteLoaderData<typeof loader>("root");
  const shell = data?.platformOrigin;

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {shell && (
          <script
            dangerouslySetInnerHTML={{
              __html: bridgeFallbackScript({ platformOrigin: shell, slug }),
            }}
          />
        )}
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

export function loader() {
  return { platformOrigin: platformOrigin() };
}

export default function App({ loaderData }: Route.ComponentProps) {
  useReportLocation(loaderData.platformOrigin);
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  // The root loader has usually still run, e.g. for a 404, so the shell can
  // still follow the app here.
  useReportLocation(useRouteLoaderData<typeof loader>("root")?.platformOrigin);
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
