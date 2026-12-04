import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@poc/ui/components/sidebar";
import { NavLink, useMatch } from "react-router";

import { type App, apps } from "../lib/apps";
import { MenuButton } from "./menu-button";

/**
 * Links to the app's path in the shell or, given `href`, out of this frame to that
 * URL in the whole window.
 */
function AppNavItem({ app, href }: { app: App; href?: string }) {
  // Any path inside the app, e.g. /worker/jobs/42, makes it current.
  const current = useMatch(`/${app.slug}/*`) !== null;
  // On small screens the sidebar is a drawer over the page: choosing closes it.
  const { setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);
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
            onClick={close}
          >
            {content}
          </a>
        ) : (
          // NavLink sets aria-current="page" itself when its path matches.
          <NavLink to={`/${app.slug}`} onClick={close}>
            {content}
          </NavLink>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Given `shellUrl` (in a Bridged Shell), each app's link leaves the Bridge for
 * its Shell URL there, instead of switching apps inside this frame.
 */
export function AppSidebar({ shellUrl }: { shellUrl?: string }) {
  return (
    <Sidebar collapsible="icon">
      {/*
        Same height as the page header, so the menu button lines up with it.
        12px each side centres the 32px button in the 56px collapsed sidebar,
        and keeps it there when the sidebar opens.
      */}
      <SidebarHeader className="h-12 items-start justify-center border-b border-sidebar-border px-3">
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
                  href={shellUrl && new URL(`/${app.slug}`, shellUrl).href}
                />
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
