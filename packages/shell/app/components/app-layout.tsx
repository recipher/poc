import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import { AppHeader, type User } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import type { AppSlug } from "../lib/apps";

export function AppLayout({
  sidebarOpen,
  user,
  appLinks,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  appLinks?: Record<AppSlug, string>;
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      // Wide enough for the 40px nav buttons and the group's 8px padding.
      style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
    >
      <AppSidebar appLinks={appLinks} />
      <SidebarInset>
        <AppHeader user={user} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
