import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import type { AppSlug } from "../apps";
import type { Theme } from "../theme";
import {
  AppHeader,
  type ImpersonationState,
  type TopWindowUrl,
  type User,
} from "./app-header";
import { type AppLinks, AppSidebar } from "./app-sidebar";

export type { AppLink, AppLinks } from "./app-sidebar";
export type { ImpersonationState, TopWindowUrl, User };

/**
 * The navigation and header around a page, from plain props: the User and
 * the names of their roles (leaving out the Apps they have no role for; the
 * Impersonated User's, while `impersonation` has an Impersonator), the
 * App being shown (if any), where each App's entry goes, whether the
 * sidebar starts in full mode (`readSidebarOpen`), and the chosen theme
 * (`readTheme`), for the theme toggle's server-rendered icon. Switching
 * back from an Impersonation returns the top window to `topWindowUrl`, this
 * window's own by default.
 */
export function AppLayout({
  sidebarOpen,
  user,
  impersonation,
  topWindowUrl,
  roles,
  theme,
  current,
  links,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  impersonation?: ImpersonationState;
  topWindowUrl?: TopWindowUrl;
  roles: readonly string[];
  theme?: Theme;
  current?: AppSlug;
  links: AppLinks;
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      // Wide enough for the 40px nav buttons and the group's 8px padding.
      style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
    >
      <AppSidebar current={current} links={links} roles={roles} />
      <SidebarInset>
        <AppHeader
          user={user}
          impersonation={impersonation}
          topWindowUrl={topWindowUrl}
          theme={theme}
        />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
