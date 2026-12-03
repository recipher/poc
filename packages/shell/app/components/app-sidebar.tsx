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
import {
  SidebarUserSlot,
  type User,
  type Variant,
} from "./user-menu.prototype";

/**
 * Links to the app's path in the shell or, given `href`, out of this frame to that
 * URL in the whole window.
 */
function AppNavItem({ app, href }: { app: App; href?: string }) {
  // Any path inside the app, e.g. /worker/jobs/42, makes it current.
  const current = useMatch(`/${app.slug}/*`) !== null;
  const content = (
    <>
      {/* Faded until current. */}
      <app.icon className={current ? undefined : "opacity-60"} />
      <span>{app.label}</span>
    </>
  );

  return (
    <SidebarMenuItem>
      {/* 40px buttons with a 20px icon, keeping the usual padding when collapsed. */}
      <SidebarMenuButton
        asChild
        isActive={current}
        className="h-10 p-2.5 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-2.5! [&_svg]:size-5"
      >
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
  user,
  variant,
}: {
  appLinks?: Record<AppSlug, string>;
  user: User;
  variant: Variant;
}) {
  return (
    <Sidebar collapsible="icon">
      {/* Same height as the page header, so the menu button lines up with it. */}
      <SidebarHeader className="h-12 justify-center border-b border-sidebar-border group-data-[collapsible=icon]:items-center">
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
      <SidebarUserSlot user={user} variant={variant} />
    </Sidebar>
  );
}
