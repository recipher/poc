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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { Link } from "react-router";

import { type App, type AppSlug, apps } from "../apps";
import { MenuButton } from "./menu-button";

/**
 * Where an App's entry goes: a router link (`to`), or an `href` in the window
 * its `target` names. An App with none is an inert entry.
 */
export type AppLink = { to: string } | { href: string; target?: string };
export type AppLinks = Partial<Record<AppSlug, AppLink>>;

function AppNavItem({
  app,
  link,
  current,
}: {
  app: App;
  link: AppLink | undefined;
  current: boolean;
}) {
  // On small screens the sidebar is a drawer over the page: choosing closes it.
  const { setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);
  const ariaCurrent = current ? "page" : undefined;
  const content = (
    <>
      {/* Faded until current. */}
      <app.icon className={current ? undefined : "opacity-60"} />
      <span>{app.label}</span>
    </>
  );

  const entry = !link ? (
    // No href, so it goes nowhere; the role keeps it announced as a
    // (disabled) link, and focus still reaches the tooltip.
    <a role="link" aria-disabled="true" tabIndex={0}>
      {content}
    </a>
  ) : "to" in link ? (
    <Link to={link.to} aria-current={ariaCurrent} onClick={close}>
      {content}
    </Link>
  ) : (
    <a
      href={link.href}
      target={link.target}
      aria-current={ariaCurrent}
      onClick={close}
    >
      {content}
    </a>
  );

  const button = (
    // 40px buttons with a 20px icon, keeping the usual padding when collapsed.
    <SidebarMenuButton
      asChild
      isActive={current}
      className="h-10 p-2.5 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-2.5! [&_svg]:size-5"
    >
      {entry}
    </SidebarMenuButton>
  );

  return (
    <SidebarMenuItem>
      {link ? (
        button
      ) : (
        <Tooltip>
          {/* On a wrapper: the disabled entry itself takes no pointer events. */}
          <TooltipTrigger asChild>
            <span className="block">{button}</span>
          </TooltipTrigger>
          <TooltipContent side="right">Not running in Isolation</TooltipContent>
        </Tooltip>
      )}
    </SidebarMenuItem>
  );
}

/**
 * The Apps' navigation: `current` is the App being shown, if any, and `links`
 * says where each App's entry goes.
 */
export function AppSidebar({
  current,
  links,
}: {
  current?: AppSlug;
  links: AppLinks;
}) {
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
                  link={links[app.slug]}
                  current={app.slug === current}
                />
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
