"use client";

import {
  type AppSlug,
  unmigratedApplications,
  type VisibleApps,
} from "../apps";
import type { Isolation, PlannedInIsolation } from "../isolation";
import type { Theme } from "../theme-script";
import { AppLayout, type ImpersonationState, type User } from "./app-layout";
import { PlannedMaintenanceBanners } from "./planned-maintenance-banner";

export {
  type Isolation,
  isolationData,
  type PlannedInIsolation,
} from "../isolation";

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
      {planned && <PlannedMaintenanceBanners slug={slug} {...planned} />}
      {children}
    </AppLayout>
  );
}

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
