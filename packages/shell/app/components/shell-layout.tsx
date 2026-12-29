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

const router: RouterLinks = { Link, NavLink };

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
