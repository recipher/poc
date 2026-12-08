import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@poc/ui/components/sidebar";
import { Fragment } from "react";
import { NavLink } from "react-router";

import {
  type App,
  type AppSlug,
  apps,
  canSee,
  type UnmigratedApplication,
} from "../apps";
import { MenuButton } from "./menu-button";

/**
 * Where an App's entry goes: a router `NavLink` (`to`), current and `active`
 * while the route is at or under it, as the Shell's are; or an `href` in the
 * window its `target` names, current when it's the `current` App. An App with
 * none is an inert entry.
 */
export type AppLink = { to: string } | { href: string; target?: string };
export type AppLinks = Partial<Record<AppSlug, AppLink>>;

function AppNavItem({
  app,
  link,
  current,
  onChoose,
}: {
  app: Pick<App | UnmigratedApplication, "label" | "icon">;
  link: AppLink | undefined;
  current: boolean;
  /** Hears the entry being chosen. */
  onChoose?: () => void;
}) {
  // On small screens the sidebar is a drawer over the page: choosing closes it.
  const { setOpenMobile } = useSidebar();
  const close = () => {
    setOpenMobile(false);
    onChoose?.();
  };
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
    // (disabled) link.
    <a role="link" aria-disabled="true">
      {content}
    </a>
  ) : "to" in link ? (
    // NavLink sets aria-current="page" itself while the route is under it.
    <NavLink to={link.to} onClick={close}>
      {content}
    </NavLink>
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

  return (
    <SidebarMenuItem>
      {/* 40px buttons with a 20px icon, keeping the usual padding when collapsed. */}
      <SidebarMenuButton
        asChild
        isActive={current}
        className="h-10 p-2.5 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-2.5! [&_svg]:size-5"
      >
        {entry}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * The Apps' navigation: `current` is the App being shown, if any, and `links`
 * says where each App's entry goes. It leaves out each App whose role isn't
 * among the User's `roles`, and the header Apps (reached from the header), and
 * pins the footer Apps to the bottom.
 *
 * Below the Apps, after a line, come the `unmigrated` Applications: each
 * entry leaves the Shell for its address, in the whole window, and
 * `onLeave` hears it chosen first, so the Shell can record leaving.
 */
export function AppSidebar({
  current,
  links,
  roles,
  unmigrated = [],
  onLeave,
}: {
  current?: AppSlug;
  links: AppLinks;
  roles: readonly string[];
  unmigrated?: readonly UnmigratedApplication[];
  onLeave?: (application: UnmigratedApplication) => void;
}) {
  const visible = apps.filter((app) => canSee(app, roles) && !inHeader(app));
  const renderItems = (list: readonly App[]) =>
    list.map((app, index) => (
      <Fragment key={app.slug}>
        {/* A line between a separated App and the entries above it. */}
        {index > 0 && isSeparated(app) && (
          <SidebarSeparator asChild decorative={false} className="my-1">
            <li />
          </SidebarSeparator>
        )}
        <AppNavItem
          app={app}
          link={links[app.slug]}
          current={app.slug === current}
        />
      </Fragment>
    ));
  const footer = visible.filter(inFooter);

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
      {/*
        One navigation for both the main list and the footer, filling the
        rest of the sidebar so the footer sits at its bottom.
      */}
      <nav aria-label="Apps" className="flex min-h-0 flex-1 flex-col">
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              {renderItems(visible.filter((app) => !inFooter(app)))}
              {unmigrated.length > 0 && (
                <SidebarSeparator asChild decorative={false} className="my-1">
                  <li />
                </SidebarSeparator>
              )}
              {unmigrated.map((application) => (
                <AppNavItem
                  key={application.slug}
                  app={application}
                  link={{ href: application.href, target: "_top" }}
                  current={false}
                  onChoose={() => onLeave?.(application)}
                />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        {footer.length > 0 && (
          <SidebarFooter>
            <SidebarMenu>{renderItems(footer)}</SidebarMenu>
          </SidebarFooter>
        )}
      </nav>
    </Sidebar>
  );
}

/** Whether an App is pinned to the bottom of the sidebar. */
function inFooter(app: App): boolean {
  return "placement" in app && app.placement === "footer";
}

/** Whether an App is reached from the header, not the sidebar. */
function inHeader(app: App): boolean {
  return "placement" in app && app.placement === "header";
}

/** Whether an App has a line between it and the entries above it. */
function isSeparated(app: App): boolean {
  return "separated" in app && app.separated;
}
