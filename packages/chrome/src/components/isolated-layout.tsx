import type { AppSlug } from "../apps";
import { AppLayout, type User } from "./app-layout";

/**
 * An Isolated App's navigation and header around its page (ADR 0006): its
 * own entry is current and goes to its own `/`, and the other Apps' entries
 * are inert, since they aren't running. No Sign out yet: the App has no
 * `/auth/logout` of its own.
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
      links={{ [slug]: { to: "/" } }}
      canSignOut={false}
    >
      {children}
    </AppLayout>
  );
}
