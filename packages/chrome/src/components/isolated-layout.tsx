import type { AppSlug } from "../apps";
import { readSidebarOpen } from "../sidebar-state";
import { readTheme, type Theme } from "../theme";
import { AppLayout, type User } from "./app-layout";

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

/** What an Isolated App's root loader hands {@link ChromeInIsolation}. */
export type Isolation = {
  user: User;
  roles: readonly string[];
  sidebarOpen: boolean;
  theme?: Theme;
};

/**
 * For an Isolated App's root loader: the User and their roles, and the
 * sidebar's saved mode and the chosen theme from the request's cookie.
 */
export function isolationData(
  request: Request,
  user: User & { roles: readonly string[] },
): Isolation {
  const cookie = request.headers.get("Cookie");
  return {
    user,
    roles: user.roles,
    sidebarOpen: readSidebarOpen(cookie),
    theme: readTheme(cookie),
  };
}

/**
 * An App's page, in an {@link IsolatedLayout} given `isolation` (the root
 * loader's {@link isolationData}, in Isolation), and on its own otherwise:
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
