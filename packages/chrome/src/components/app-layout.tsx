import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import type { AppSlug } from "../apps";
import type { Theme } from "../theme";
import { AppHeader, type User } from "./app-header";
import { type AppLinks, AppSidebar } from "./app-sidebar";

export type { AppLink, AppLinks } from "./app-sidebar";
export type { User };

/**
 * The navigation and header around a page, from plain props: the User, the
 * App being shown (if any), where each App's entry goes, whether the
 * sidebar starts in full mode (`readSidebarOpen`), and the chosen theme
 * (`readTheme`), for the theme toggle's server-rendered icon.
 */
export function AppLayout({
  sidebarOpen,
  user,
  theme,
  current,
  links,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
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
      <AppSidebar current={current} links={links} />
      <SidebarInset>
        <AppHeader user={user} theme={theme} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
