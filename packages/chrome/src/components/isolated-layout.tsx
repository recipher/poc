"use client";

import {
  type AppSlug,
  unmigratedApplications,
  type VisibleApps,
} from "../apps";
import type { Isolation, PlannedInIsolation } from "../isolation";
import type { Theme } from "../theme-script";
import { AppLayout, type ImpersonationState, type User } from "./app-layout";
import { PlannedMaintenanceBanner } from "./planned-maintenance-banner";

export {
  type Isolation,
  isolationData,
  type PlannedInIsolation,
} from "../isolation";

/**
 * An Isolated App's navigation and header around its page (ADR 0006): its
 * own entry is current on every page and goes to its own `/`, and the other
 * Apps' entries are inert, since they aren't running, as are the Unmigrated
 * Applications' (ADR 0041). It leaves out the gated entries the User
 * doesn't see (`visibleApps`), as the Shell does, and while FGA is
 * unavailable offers to reload the page. Sign out posts to the App's own
 * `/auth/logout`, and the theme toggle keeps the App's own choice.
 * Given `impersonation` (ADR 0015), its user menu offers "Sign in as…" and
 * "Switch back" as the Shell's does, posting to the App's own routes.
 * Above the page, it shows the banner for the suite's Planned Maintenance
 * and the App's own in `planned` (ADR 0054), as the Shell would.
 */
export function IsolatedLayout({
  slug,
  sidebarOpen,
  user,
  impersonation,
  visibleApps,
  theme,
  planned,
  children,
}: {
  slug: AppSlug;
  sidebarOpen: boolean;
  user: User;
  impersonation?: ImpersonationState;
  visibleApps: VisibleApps;
  theme?: Theme;
  planned?: PlannedInIsolation;
  children: React.ReactNode;
}) {
  return (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={user}
      impersonation={impersonation}
      visibleApps={visibleApps}
      theme={theme}
      current={slug}
      // A plain link, not a NavLink: a NavLink to `/` is current only at `/`.
      links={{ [slug]: { href: "/" } }}
      // With no address, so inert: Isolation needs none (ADR 0041).
      unmigrated={unmigratedApplications}
    >
      {planned?.suite && (
        <PlannedMaintenanceBanner {...planned.suite} now={planned.now} />
      )}
      {planned?.app && (
        <PlannedMaintenanceBanner
          slug={slug}
          {...planned.app}
          now={planned.now}
        />
      )}
      {children}
    </AppLayout>
  );
}

/**
 * An App's page, in an {@link IsolatedLayout} given `isolation` (the root's
 * `isolationData`, in Isolation), and on its own otherwise:
 * in Shell mode, where the Shell draws the navigation and header, or when
 * the root's loader failed.
 */
export function ChromeInIsolation({
  slug,
  isolation,
  children,
}: {
  slug: AppSlug;
  isolation: Isolation | undefined;
  children: React.ReactNode;
}) {
  if (!isolation) return children;
  return (
    <IsolatedLayout slug={slug} {...isolation}>
      {children}
    </IsolatedLayout>
  );
}
