import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";
import { TooltipProvider } from "@poc/ui/components/tooltip";

import { AppHeader, type User } from "./app-header";
import { AppSidebar, type AppUrls } from "./app-sidebar";

export function AppLayout({
  sidebarOpen,
  user,
  appUrls,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  appUrls: AppUrls;
  children: React.ReactNode;
}) {
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar appUrls={appUrls} />
        <SidebarInset>
          <AppHeader user={user} />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
