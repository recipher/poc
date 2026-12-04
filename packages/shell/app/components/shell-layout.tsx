import { apps, findApp } from "@poc/chrome/apps";
import {
  type AppLinks,
  AppLayout,
  type User,
} from "@poc/chrome/components/app-layout";
import { useMatch } from "react-router";

/**
 * The Shell's navigation and header around a page. The App shown is the one
 * the route is in (any path under `/<slug>`). Each App's entry switches to it
 * in place or, given `shellUrl` (in a Bridged Shell), leaves the Bridge for
 * its Shell URL in the whole window (ADR 0002).
 */
export function ShellLayout({
  sidebarOpen,
  user,
  shellUrl,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  shellUrl?: string;
  children: React.ReactNode;
}) {
  const current = findApp(useMatch("/:app/*")?.params.app)?.slug;
  const links: AppLinks = Object.fromEntries(
    apps.map(({ slug }) => [
      slug,
      shellUrl
        ? { href: new URL(`/${slug}`, shellUrl).href, target: "_top" }
        : { to: `/${slug}` },
    ]),
  );

  return (
    <AppLayout
      sidebarOpen={sidebarOpen}
      user={user}
      current={current}
      links={links}
    >
      {children}
    </AppLayout>
  );
}
