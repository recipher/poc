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

import { type App, type AppSlug, apps } from "../lib/apps";
import { MenuButton } from "./menu-button";

/**
 * Links to the app's path in the shell or, given `href`, out of this frame to that
 * URL in the whole window.
 */
function AppNavItem({ app, href }: { app: App; href?: string }) {
  // Any path inside the app, e.g. /worker/jobs/42, makes it current.
  const current = useMatch(`/${app.slug}/*`) !== null;
  const content = (
    <>
      <app.icon />
      <span>{app.label}</span>
    </>
  );

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={current}>
        {href ? (
          <a
            href={href}
            target="_top"
            aria-current={current ? "page" : undefined}
          >
            {content}
          </a>
        ) : (
          // NavLink sets aria-current="page" itself when its path matches.
          <NavLink to={`/${app.slug}`}>{content}</NavLink>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** `appLinks` sends each app's link to that URL instead of its path in the shell. */
export function AppSidebar({
  appLinks,
}: {
  appLinks?: Record<AppSlug, string>;
}) {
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
                <AppNavItem
                  key={app.slug}
                  app={app}
                  href={appLinks?.[app.slug]}
                />
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
