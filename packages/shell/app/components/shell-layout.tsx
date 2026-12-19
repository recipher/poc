import { useAssistantPanel } from "@poc/assistant/panel";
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
import { PlannedMaintenanceBanners } from "@poc/chrome/components/planned-maintenance-banner";
import type { Planned } from "@poc/chrome/planned-maintenance";
import { type Theme, useTheme } from "@poc/chrome/theme";
import { ownHref } from "@poc/frame/shell";
import type { NotificationsSettings } from "@poc/notifications";
import { Toaster } from "@poc/ui/components/sonner";
import {
  Link,
  NavLink,
  useMatch,
  useNavigate,
  useRevalidator,
} from "react-router";

import { useBell } from "../lib/bell";
import { recordLeaving } from "../lib/page-views";
import { usePlannedMaintenance } from "../lib/planned-maintenance";

/** The chrome draws the Shell's own `to` links with these. */
const router: RouterLinks = { Link, NavLink };

/**
 * The Shell's navigation and Shell header around a page. The App shown is the one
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
 * The Shell header's bell is live given `notifications` (the root loader's), and
 * inert without. A new Notification shows in a toast, in this window, except
 * while the Inbox is shown. In a Bridged Shell, opening a Notification asks
 * the Bridge to leave for it, as an App's link to another App does.
 *
 * The Shell header's speech bubble opens the Assistant's panel, which floats
 * over the page and, living in this layout, stays open as the User moves
 * between Apps.
 *
 * The navigation lists the Unmigrated Applications with an address in
 * `unmigratedHrefs` (the root loader's), and records leaving for one as a
 * Page view (ADR 0041). It marks the Apps in `maintenance` (the root
 * loader's) as under Maintenance (ADR 0048). Above the page, and so above
 * an App's frame, it shows the banners for what's in `planned` (ADR 0054),
 * as of `now`, when the loader ran: the suite's, and the current App's
 * beside it, neither winning, since they may be for different times. The
 * App's waits while the App is under Maintenance, so it never shows beside
 * its maintenance page; under the suite's, the Shell shows only its own
 * maintenance page. The navigation marks the Apps with their own
 * announcement; the suite's marks none. Since the root loader doesn't run again while the User stays in one
 * App, it polls the Shell's server for what's planned every 5 minutes and
 * when the tab is shown again, keeping what it has when a poll fails.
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
  maintenance,
  planned: loaded,
  now,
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
  maintenance?: readonly AppSlug[];
  planned?: Planned;
  now: number;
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
  const navigate = useNavigate();
  // Kept per User: the Impersonated User during an Impersonation.
  const assistant = useAssistantPanel(current, {
    userSub: user.id,
    shellUrl,
    onOpenPage: (address) => void navigate(address),
  });
  const { revalidate } = useRevalidator();
  const planned = usePlannedMaintenance(loaded);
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
  // Not while it's under Maintenance: its banner shows once that's off.
  const currentPlanned =
    current && !maintenance?.includes(current)
      ? planned?.apps[current]
      : undefined;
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
      maintenance={maintenance}
      planned={Object.keys(planned?.apps ?? {})}
      onLeave={({ slug, href, label }) =>
        recordLeaving(
          { bridged: shellUrl !== undefined },
          { app: slug, location: href, title: label },
        )
      }
      bell={bell}
      assistant={assistant.button}
    >
      <PlannedMaintenanceBanners
        slug={current}
        suite={planned?.suite}
        app={currentPlanned}
        now={now}
      />
      {children}
      {assistant.panel}
      <Toaster theme={shown} />
    </AppLayout>
  );
}
