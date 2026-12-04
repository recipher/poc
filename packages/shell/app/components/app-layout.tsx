import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import { AppHeader, type User } from "./app-header";
import { AppSidebar } from "./app-sidebar";

export function AppLayout({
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
  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      // Wide enough for the 40px nav buttons and the group's 8px padding.
      style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
    >
      <AppSidebar shellUrl={shellUrl} />
      <SidebarInset>
        <AppHeader user={user} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
