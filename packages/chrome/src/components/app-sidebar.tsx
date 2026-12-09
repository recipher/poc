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
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { ArrowPathIcon } from "@heroicons/react/20/solid";
import type { ReactNode } from "react";

import {
  type App,
  type AppSlug,
  apps,
  isVisible,
  type UnmigratedApplication,
  type VisibleApps,
} from "../apps";
import { MenuButton } from "./menu-button";
import { useRouterLinks } from "./router-links";

/**
 * Where an App's entry goes: a router `NavLink` (`to`, given `AppLayout`'s
 * `router`), current and `active`
 * while the route is at or under it, as the Shell's are; or an `href` in the
 * window its `target` names, current when it's the `current` App. An App with
 * none is an inert entry.
 */
export type AppLink = { to: string } | { href: string; target?: string };
export type AppLinks = Partial<Record<AppSlug, AppLink>>;

/** An Unmigrated Application the sidebar lists, with its address, `href`. */
export type UnmigratedEntry = UnmigratedApplication & { href: string };

/** NavLink sets aria-current="page" itself while the route is under it. */
function RouterNavLink(props: React.ComponentProps<"a"> & { to: string }) {
  const { NavLink } = useRouterLinks();
  return <NavLink {...props} />;
}

function AppNavItem({
  app,
  link,
  current,
  onChoose,
  leaves = false,
}: {
  app: Pick<App | UnmigratedApplication, "label" | "icon">;
  link: AppLink | undefined;
  current: boolean;
  /** Hears the entry being chosen. */
  onChoose?: () => void;
  /** Whether it leaves the platform: marked so, after its label. */
  leaves?: boolean;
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
      {leaves && (
        // 16px, against the button's 20px icons.
        <ArrowTopRightOnSquareIcon className="ml-auto size-4! opacity-60" />
      )}
    </>
  );

  const entry = !link ? (
    // No href, so it goes nowhere; the role keeps it announced as a
    // (disabled) link.
    <a role="link" aria-disabled="true">
      {content}
    </a>
  ) : "to" in link ? (
    <RouterNavLink to={link.to} onClick={close}>
      {content}
    </RouterNavLink>
  ) : (
    <a
      href={link.href}
      target={link.target}
      title={leaves ? "Opens outside the platform" : undefined}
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
 * says where each App's entry goes. It leaves out each gated App that isn't
 * among the User's `visibleApps` (ADR 0036), and the header Apps (reached
 * from the header), and pins the footer Apps to the bottom. While FGA is
 * unavailable it shows only the Apps that aren't gated, with a retry that
 * calls `onRetry` (by default, reloading the page).
 *
 * Each of the `unmigrated` Applications sits right after the App its
 * `after` names, where that App is or, left out, would be, unless it's
 * gated and not among `visibleApps`, as a gated App is. Given its address
 * (an `UnmigratedEntry`), its entry leaves the Shell for it, in the whole
 * window, marked as opening outside the platform, and `onLeave` hears it
 * chosen first, so the Shell can record leaving. Without one, as in
 * Isolation, its entry is inert, as an App's with no link is.
 */
export function AppSidebar({
  current,
  links,
  visibleApps,
  onRetry = reload,
  unmigrated = [],
  onLeave,
}: {
  current?: AppSlug;
  links: AppLinks;
  visibleApps: VisibleApps;
  onRetry?: () => void;
  unmigrated?: readonly (UnmigratedEntry | UnmigratedApplication)[];
  onLeave?: (application: UnmigratedEntry) => void;
}) {
  const inSidebar = apps.filter((app) => !inHeader(app));
  /** The entries for `list`'s Apps the User sees, and those that follow them. */
  const renderItems = (list: readonly App[]) => {
    const items: ReactNode[] = [];
    for (const app of list) {
      if (isVisible(app, visibleApps)) {
        // A line between a separated App and the entries above it.
        if (items.length > 0 && isSeparated(app)) {
          items.push(
            <SidebarSeparator
              key={`${app.slug}-line`}
              asChild
              decorative={false}
              className="my-1"
            >
              <li />
            </SidebarSeparator>,
          );
        }
        items.push(
          <AppNavItem
            key={app.slug}
            app={app}
            link={links[app.slug]}
            current={app.slug === current}
          />,
        );
      }
      for (const application of unmigrated) {
        if (application.after !== app.slug) continue;
        if (!isVisible(application, visibleApps)) continue;
        items.push(
          "href" in application ? (
            <AppNavItem
              key={application.slug}
              app={application}
              link={{ href: application.href, target: "_top" }}
              current={false}
              onChoose={() => onLeave?.(application)}
              leaves
            />
          ) : (
            <AppNavItem
              key={application.slug}
              app={application}
              link={undefined}
              current={false}
            />
          ),
        );
      }
    }
    return items;
  };
  const footer = renderItems(inSidebar.filter(inFooter));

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
              {renderItems(inSidebar.filter((app) => !inFooter(app)))}
              {visibleApps === "unavailable" && <Retry onRetry={onRetry} />}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        {footer.length > 0 && (
          <SidebarFooter>
            <SidebarMenu>{footer}</SidebarMenu>
          </SidebarFooter>
        )}
      </nav>
    </Sidebar>
  );
}

/**
 * In place of the gated Apps while FGA is unavailable: says so (in full
 * mode) and offers to ask again.
 */
function Retry({ onRetry }: { onRetry: () => void }) {
  return (
    <SidebarMenuItem>
      <p className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
        Couldn't load your Apps
      </p>
      <SidebarMenuButton
        onClick={onRetry}
        className="h-10 p-2.5 group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-2.5! [&_svg]:size-5"
      >
        <ArrowPathIcon className="opacity-60" />
        <span>Try again</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function reload() {
  window.location.reload();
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
