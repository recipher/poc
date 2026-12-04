import { canSee, findApp } from "@poc/chrome/apps";
import type { Isolation } from "@poc/chrome/components/isolated-layout";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { readSidebarOpen } from "@poc/chrome/sidebar-state";
import { readTheme } from "@poc/chrome/theme-script";
import { getUser, type User } from "@poc/auth/next.server";
import { isolated } from "@poc/frame/isolation.server";
import { BridgeFallback, frameData, nextRuntime } from "@poc/frame/next.server";

import { headers } from "next/headers";
import { connection } from "next/server";

import "@poc/ui/globals.css";
import { frame, slug } from "./frame";
import { IsolatedChrome } from "./isolated-chrome";
import { NotPermitted } from "./not-permitted";
import { Providers } from "./providers";
import { ShellLink } from "./shell-link";
import { SignedIn } from "./signed-in";

/**
 * In Isolation (ADR 0006), what the navigation and header need: the User
 * and their roles, and the sidebar's saved mode and the chosen theme from the cookies. What
 * `isolationData` gives the other Apps' root loaders, which a server
 * component can't call: it lives beside the layout's client components.
 */
function isolation(
  requestHeaders: Headers,
  user: User | undefined,
): Isolation | undefined {
  if (!isolated(nextRuntime()) || !user) return undefined;
  const cookie = requestHeaders.get("Cookie");
  return {
    user,
    roles: user.roles,
    sidebarOpen: readSidebarOpen(cookie),
    theme: readTheme(cookie),
  };
}

/**
 * Admin's root layout, rendered on the server for every page (ADR 0008),
 * which are client components below it. Its scripts stay here: React warns
 * about a script a client component creates.
 */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Rendered per request, never prerendered at build: the Shell's origin
  // comes from this server's environment.
  await connection();
  const { shellOrigin, bridgeFallback } = frameData(frame);
  // Past the proxy's sign-in step, which hands it on.
  const requestHeaders = await headers();
  const user = getUser(requestHeaders);
  // Only an Administrator sees a page. The rest still get the App's side of
  // the contract (`ShellLink`), so the Shell hears from the frame.
  const permitted = !!user && canSee(findApp(slug)!, user.roles);
  return (
    // The theme script sets its class and color-scheme before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <ThemeScript />
        <BridgeFallback script={bridgeFallback} />
      </head>
      <body>
        {/* Not shown: proves to e2e that this App's server knows the User. */}
        {user && (
          <p hidden data-testid="user">
            {user.name}
          </p>
        )}
        <ShellLink shellOrigin={shellOrigin} />
        {/* In Isolation, the navigation and header the Shell would draw. */}
        <IsolatedChrome slug={slug} isolation={isolation(requestHeaders, user)}>
          {permitted ? (
            <SignedIn id={user.id}>
              <Providers>{children}</Providers>
            </SignedIn>
          ) : (
            <NotPermitted />
          )}
        </IsolatedChrome>
      </body>
    </html>
  );
}
