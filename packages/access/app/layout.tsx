import { getImpersonation, getUser } from "@poc/auth/next.server";
import { ChromeInIsolation } from "@poc/chrome/components/isolated-layout";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { isolationData } from "@poc/chrome/isolation";
import { isolated } from "@poc/frame/isolation.server";
import { BridgeFallback, frameData, nextRuntime } from "@poc/frame/next.server";

import { headers } from "next/headers";
import { connection } from "next/server";

import "@poc/ui/globals.css";
import { Providers } from "./components/providers";
import { ShellLink } from "./components/shell-link";
import { SignedIn } from "./components/signed-in";
import { Toasts } from "./components/toasts";
import { frame, slug } from "./frame";
import { isAdministrator } from "./lib/administrator";

/**
 * Access's root layout, rendered on the server for every page (ADR 0008),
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
  // In Isolation (ADR 0006), what the navigation and header need.
  const isolation =
    isolated(nextRuntime()) && user
      ? isolationData(
          { headers: requestHeaders },
          user,
          getImpersonation(requestHeaders),
        )
      : undefined;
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
        <ChromeInIsolation slug={slug} isolation={isolation}>
          {/* Only an Administrator sees a page. The rest still get the App's
              side of the contract (`ShellLink`), so the Shell hears from the
              frame. */}
          {isAdministrator(user) ? (
            <SignedIn id={user.id}>
              <Providers>{children}</Providers>
            </SignedIn>
          ) : (
            <NotPermitted app="Access" />
          )}
        </ChromeInIsolation>
        {/* In this App's own frame, never the Shell's. */}
        <Toasts />
      </body>
    </html>
  );
}
