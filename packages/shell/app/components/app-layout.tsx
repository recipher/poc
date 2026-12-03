import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import { AppHeader, type User } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import type { AppSlug } from "../lib/apps";
import { PrototypeSwitcher } from "./prototype-switcher";
import { type Variant, variants } from "./user-menu.prototype";

export function AppLayout({
  sidebarOpen,
  user,
  appLinks,
  variant,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  variant: Variant;
  appLinks?: Record<AppSlug, string>;
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      // Wide enough for the 40px nav buttons and the group's 8px padding.
      style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
    >
      <AppSidebar appLinks={appLinks} user={user} variant={variant} />
      <SidebarInset>
        <AppHeader user={user} variant={variant} />
        {children}
      </SidebarInset>
      <PrototypeSwitcher variants={variants} current={variant} />
    </SidebarProvider>
  );
}
