import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@poc/ui/components/sidebar";
import { NavLink, useMatch } from "react-router";

import { type App, apps } from "../lib/apps";
import { MenuButton } from "./menu-button";

function AppNavItem({ app }: { app: App }) {
  // Any path inside the app, e.g. /worker/jobs/42, makes it current.
  const current = useMatch(`/${app.slug}/*`) !== null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={current}>
        {/* NavLink sets aria-current="page" itself when its path matches. */}
        <NavLink to={`/${app.slug}`}>
          <app.icon />
          <span>{app.label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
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
              {apps.map((app) => (
                <AppNavItem key={app.slug} app={app} />
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
