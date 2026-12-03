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
import { frameAncestors } from "@poc/frame/csp";
import { isBridged } from "@poc/frame/shell";

import { AppLayout } from "./components/app-layout";
import { appUrls } from "./lib/apps.server";
import { readSidebarOpen } from "./lib/sidebar-state";
import { variantCookie } from "./components/prototype-switcher";
import { type Variant, variants } from "./components/user-menu.prototype";

// Only the shell itself and the apps' bridges may frame the shell.
export const middleware: Route.MiddlewareFunction[] = [
  async (_, next) => {
    const response = await next();
    const origins = Object.values(appUrls()).map((url) => new URL(url).origin);
    response.headers.set(
      "Content-Security-Policy",
      frameAncestors(["'self'", ...origins]),
    );
    return response;
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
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

export function loader({ request }: Route.LoaderArgs) {
  return {
    sidebarOpen: readSidebarOpen(request.headers.get("Cookie")),
    // Framed by an app's bridge, the sidebar leaves for the other apps' own
    // URLs rather than switching apps inside this frame.
    appLinks: isBridged(request) ? appUrls() : undefined,
    // Stub until authentication is added.
    user: {
      id: "auth0|prototype",
      name: "Johnny Hall",
      email: "johnny@example.com",
    },
    variant: readVariant(request),
  };
}

// PROTOTYPE: ?variant= wins, then the switcher's cookie, then A.
function readVariant(request: Request): Variant {
  const fromUrl = new URL(request.url).searchParams.get("variant");
  const fromCookie = request.headers
    .get("Cookie")
    ?.match(new RegExp(`${variantCookie}=([A-Z])`))?.[1];
  const key = fromUrl ?? fromCookie;
  return variants.find((v) => v.key === key)?.key ?? "A";
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <AppLayout {...loaderData}>
      <Outlet />
    </AppLayout>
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
