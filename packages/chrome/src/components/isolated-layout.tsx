"use client";

import type { AppSlug } from "../apps";
import type { Isolation } from "../isolation";
import type { Theme } from "../theme-script";
import { AppLayout, type User } from "./app-layout";

export { type Isolation, isolationData } from "../isolation";

/**
 * An Isolated App's navigation and header around its page (ADR 0006): its
 * own entry is current on every page and goes to its own `/`, and the other
 * Apps' entries are inert, since they aren't running. It leaves out the Apps
 * the User has no role for, as the Shell does. Sign out posts to the
 * App's own `/auth/logout`, and the theme toggle keeps the App's own choice.
 */
export function IsolatedLayout({
  slug,
  sidebarOpen,
  user,
  roles,
  theme,
  children,
}: {
  slug: AppSlug;
  sidebarOpen: boolean;
  user: User;
  roles: readonly string[];
  theme?: Theme;
  children: React.ReactNode;
}) {
  return (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={user}
      roles={roles}
      theme={theme}
      current={slug}
      // A plain link, not a NavLink: a NavLink to `/` is current only at `/`.
      links={{ [slug]: { href: "/" } }}
    >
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
