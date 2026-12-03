import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@poc/ui/components/sidebar";
import { HammerIcon, LayoutDashboardIcon, UserIcon } from "lucide-react";

import { MenuButton } from "./menu-button";

export type AppUrls = { home: string; worker: string; account: string };

/**
 * The nav items carry their URLs, but navigation isn't wired up yet, so the
 * items render as inert buttons.
 */
function navItems(appUrls: AppUrls) {
  return [
    {
      label: "Home",
      icon: LayoutDashboardIcon,
      href: appUrls.home,
      current: false,
    },
    { label: "Worker", icon: HammerIcon, href: appUrls.worker, current: false },
    { label: "Account", icon: UserIcon, href: appUrls.account, current: false },
  ];
}

export function AppSidebar({ appUrls }: { appUrls: AppUrls }) {
  return (
    <Sidebar collapsible="icon">
      {/* Same height as the page header, so the menu button lines up with it. */}
      <SidebarHeader className="h-12 justify-center border-b border-sidebar-border">
        <MenuButton />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Apps">
            <SidebarMenu>
              {navItems(appUrls).map((item) => (
                <SidebarMenuItem key={item.label}>
                  <SidebarMenuButton
                    type="button"
                    isActive={item.current}
                    aria-current={item.current ? "page" : undefined}
                  >
                    <item.icon />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
