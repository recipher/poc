import type { AppSlug } from "../apps";
import { readSidebarOpen } from "../sidebar-state";
import { AppLayout, type User } from "./app-layout";

/**
 * An Isolated App's navigation and header around its page (ADR 0006): its
 * own entry is current on every page and goes to its own `/`, and the other
 * Apps' entries are inert, since they aren't running. Sign out posts to the
 * App's own `/auth/logout`.
 */
export function IsolatedLayout({
  slug,
  sidebarOpen,
  user,
  children,
}: {
  slug: AppSlug;
  sidebarOpen: boolean;
  user: User;
  children: React.ReactNode;
}) {
  return (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={user}
      current={slug}
      // A plain link, not a NavLink: a NavLink to `/` is current only at `/`.
      links={{ [slug]: { href: "/" } }}
    >
      {children}
    </AppLayout>
  );
}

/** What an Isolated App's root loader hands {@link ChromeInIsolation}. */
export type Isolation = { user: User; sidebarOpen: boolean };

/**
 * For an Isolated App's root loader: the User, and the sidebar's saved mode
 * from the request's cookie.
 */
export function isolationData(request: Request, user: User): Isolation {
  return { user, sidebarOpen: readSidebarOpen(request.headers.get("Cookie")) };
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
