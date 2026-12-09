import {
  type AppSlug,
  apps,
  findApp,
  unmigratedApplications,
  type UnmigratedSlug,
  type VisibleApps,
} from "@poc/chrome/apps";
import {
  type AppLinks,
  type ImpersonationState,
  AppLayout,
  type RouterLinks,
  type TopWindowUrl,
  type UnmigratedEntry,
  type User,
} from "@poc/chrome/components/app-layout";
import { type Theme, useTheme } from "@poc/chrome/theme";
import { ownHref } from "@poc/frame/shell";
import type { NotificationsSettings } from "@poc/notifications";
import { Toaster } from "@poc/ui/components/sonner";
import { Link, NavLink, useMatch, useRevalidator } from "react-router";

import { useBell } from "../lib/bell";
import { recordLeaving } from "../lib/page-views";

/** The chrome draws the Shell's own `to` links with these. */
const router: RouterLinks = { Link, NavLink };

/**
 * The Shell's navigation and header around a page. The App shown is the one
 * the route is in (any path under `/<slug>`). Each App's entry switches to it
 * in place or, given `shellUrl` (in a Bridged Shell), leaves the Bridge for
 * its Shell URL in the whole window (ADR 0002). It leaves out the gated
 * Apps the User doesn't see, `visibleApps` (ADR 0036): while impersonating,
 * the Impersonated User (ADR 0015), whose Impersonator `impersonation`
 * names. While FGA is unavailable it shows only the Apps outside FGA, with
 * a retry that loads the root again.
 *
 * Switching back returns the top window to the page it's on: in a Bridged
 * Shell, given `appUrls`, the Own URL its Bridge shows, since this window's
 * own address is the marked Shell URL inside the Bridge's frame.
 *
 * The header's bell is live given `notifications` (the root loader's), and
 * inert without. A new Notification shows in a toast, in this window, except
 * while the Inbox is shown. In a Bridged Shell, opening a Notification asks
 * the Bridge to leave for it, as an App's link to another App does.
 *
 * The navigation lists each Unmigrated Application with an address in
 * `unmigratedHrefs` (the root loader's, by slug), right after the App it
 * follows, and leaves out the others. Each leaves the Shell (and any
 * Bridge) for its address, recorded as a Page view with its slug as the App
 * and its address as the Location.
 */
export function ShellLayout({
  sidebarOpen,
  user,
  visibleApps,
  impersonation,
  theme,
  shellUrl,
  appUrls,
  notifications,
  unmigratedHrefs = {},
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  visibleApps: VisibleApps;
  impersonation?: ImpersonationState;
  theme?: Theme;
  shellUrl?: string;
  appUrls?: Partial<Record<AppSlug, string>>;
  notifications?: NotificationsSettings;
  unmigratedHrefs?: Partial<Record<UnmigratedSlug, string>>;
  children: React.ReactNode;
}) {
  const current = findApp(useMatch("/:app/*")?.params.app)?.slug;
  const currentUrl = current && appUrls?.[current];
  // A Bridged Shell's Bridge is the current App's, at its Own URL.
  const bridge =
    shellUrl && currentUrl
      ? { shellUrl, origin: new URL(currentUrl).origin }
      : undefined;
  // The Inbox's own list shows arrivals, so no toast as well.
  const bell = useBell(notifications, {
    bridge,
    toasts: current !== "inbox",
  });
  const { shown } = useTheme(theme);
  const { revalidate } = useRevalidator();
  const links: AppLinks = Object.fromEntries(
    apps.map(({ slug }) => [
      slug,
      shellUrl
        ? { href: new URL(`/${slug}`, shellUrl).href, target: "_top" }
        : { to: `/${slug}` },
    ]),
  );
  const unmigrated: UnmigratedEntry[] = unmigratedApplications.flatMap(
    (application) => {
      const href = unmigratedHrefs[application.slug];
      return href ? [{ ...application, href }] : [];
    },
  );
  const topWindowUrl: TopWindowUrl | undefined =
    current && currentUrl
      ? () => ownHref(currentUrl, current, window.location)
      : undefined;

  return (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={user}
      impersonation={impersonation}
      topWindowUrl={topWindowUrl}
      visibleApps={visibleApps}
      onRetry={() => void revalidate()}
      theme={theme}
      current={current}
      links={links}
      router={router}
      unmigrated={unmigrated}
      onLeave={({ slug, href, label }) =>
        recordLeaving(
          { bridged: shellUrl !== undefined },
          { app: slug, location: href, title: label },
        )
      }
      bell={bell}
    >
      {children}
      <Toaster theme={shown} />
    </AppLayout>
  );
}
