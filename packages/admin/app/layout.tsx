import { canSee, findApp } from "@poc/chrome/apps";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { getUser } from "@poc/auth/next.server";
import { BridgeFallback, frameData } from "@poc/frame/next.server";

import { headers } from "next/headers";
import { connection } from "next/server";

import "@poc/ui/globals.css";
import { frame } from "./frame";
import { NotPermitted } from "./not-permitted";
import { ShellLink } from "./shell-link";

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
  const user = getUser(await headers());
  // Only an Administrator sees a page. The rest still get the App's side of
  // the contract (`ShellLink`), so the Shell hears from the frame.
  const permitted = !!user && canSee(findApp("admin")!, user.roles);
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
        {permitted ? children : <NotPermitted />}
      </body>
    </html>
  );
}
