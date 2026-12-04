import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";
import { TooltipProvider } from "@poc/ui/components/tooltip";

import type { AppSlug } from "../apps";
import { AppHeader, type User } from "./app-header";
import { type AppLinks, AppSidebar } from "./app-sidebar";

export type { AppLink, AppLinks } from "./app-sidebar";
export type { User };

/**
 * The navigation and header around a page, from plain props: the User, the
 * App being shown (if any), where each App's entry goes, and whether the
 * sidebar starts in full mode (`readSidebarOpen`). `canSignOut={false}`
 * leaves Sign out out of the User menu.
 */
export function AppLayout({
  sidebarOpen,
  user,
  current,
  links,
  canSignOut,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  current?: AppSlug;
  links: AppLinks;
  canSignOut?: boolean;
  children: React.ReactNode;
}) {
  return (
    // For the inert entries' tooltips.
    <TooltipProvider>
      <SidebarProvider
        defaultOpen={sidebarOpen}
        // Wide enough for the 40px nav buttons and the group's 8px padding.
        style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
      >
        <AppSidebar current={current} links={links} />
        <SidebarInset>
          <AppHeader user={user} canSignOut={canSignOut} />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
