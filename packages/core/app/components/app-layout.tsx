import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import { AppHeader, type User } from "./app-header";
import { AppSidebar } from "./app-sidebar";

export function AppLayout({
  sidebarOpen,
  user,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider defaultOpen={sidebarOpen}>
      <AppSidebar />
      <SidebarInset>
        <AppHeader user={user} />
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
