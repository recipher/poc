import { getImpersonation, getUser } from "@poc/auth/next.server";
import { ChromeInIsolation } from "@poc/chrome/components/isolated-layout";
import { ThemeScript } from "@poc/chrome/components/theme-script";
import { Toasts } from "@poc/chrome/components/toasts";
import { isolationData } from "@poc/chrome/isolation";
import { appsVisibleTo } from "@poc/fga";
import { isolated } from "@poc/frame/isolation.server";
import { BridgeFallback, frameData, nextRuntime } from "@poc/frame/next.server";

import { headers } from "next/headers";
import { connection } from "next/server";

import "@poc/ui/globals.css";
import { InboxSetup } from "./components/inbox-setup";
import { Providers } from "./components/providers";
import { ShellContract } from "./components/shell-contract";
import { slug } from "./app";
import { frame } from "./frame";
import { auth } from "./lib/auth.server";
import { fga } from "./lib/fga.server";
import { notificationsSettingsFor } from "@poc/notifications/server";

/**
 * The Inbox's root layout, rendered on the server for every page (ADR
 * 0008), which are client components below it. Its server's only Novu work
 * is here: hashing the effective User's email (the Impersonated User's
 * during an Impersonation) and handing the pages Novu's public settings.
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
  // The gated Apps the effective User sees (ADR 0036): their App folders,
  // and Isolation's sidebar. FGA's silence leaves none, never breaking the
  // page.
  const visibleApps = user
    ? await appsVisibleTo(fga.asker(user.email))
    : "unavailable";
  // In Isolation (ADR 0006), what the navigation and Shell header need, and the
  // banners for the suite's Planned Maintenance and the Inbox's own (ADR
  // 0054), which in Shell mode the Shell shows.
  const isolation =
    isolated(nextRuntime()) && user
      ? isolationData(
          { headers: requestHeaders },
          user,
          visibleApps,
          getImpersonation(requestHeaders),
          await auth.maintenance.plannedFor(slug),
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
        <ShellContract shellOrigin={shellOrigin} />
        {/* In Isolation, the navigation and Shell header the Shell would draw. */}
        <ChromeInIsolation slug={slug} isolation={isolation}>
          {/* Every signed-in User has an Inbox; sign-in lets no one else
              this far. */}
          {user && (
            <InboxSetup
              settings={notificationsSettingsFor(user.email)}
              shellOrigin={shellOrigin}
              visibleApps={visibleApps}
            >
              <Providers>{children}</Providers>
            </InboxSetup>
          )}
        </ChromeInIsolation>
        <Toasts />
      </body>
    </html>
  );
}
