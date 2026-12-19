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
import {
  ArrowTopRightOnSquareIcon,
  ClockIcon,
  WrenchScrewdriverIcon,
} from "@heroicons/react/16/solid";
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
  maintenance = false,
  planned = false,
}: {
  app: Pick<App | UnmigratedApplication, "label" | "icon">;
  link: AppLink | undefined;
  current: boolean;
  /** Hears the entry being chosen. */
  onChoose?: () => void;
  /** Whether it leaves the platform: marked so, after its label. */
  leaves?: boolean;
  /** Whether it's under Maintenance (ADR 0048): marked so, after its label. */
  maintenance?: boolean;
  /**
   * Whether it has Planned Maintenance (ADR 0054): marked so, after its
   * label, unless it's under Maintenance already.
   */
  planned?: boolean;
}) {
  // On small screens the sidebar is a drawer over the page: choosing closes it.
  const { setOpenMobile } = useSidebar();
  const close = () => {
    setOpenMobile(false);
    onChoose?.();
  };
  const ariaCurrent = current ? "page" : undefined;
  // Being under Maintenance now says more than Planned Maintenance to come.
  const mark = maintenance
    ? {
        label: "(under maintenance)",
        title: "Under maintenance",
        Icon: WrenchScrewdriverIcon,
      }
    : planned
      ? {
          label: "(maintenance planned)",
          title: "Maintenance planned",
          Icon: ClockIcon,
        }
      : undefined;
  const content = (
    <>
      {/* Faded until current. */}
      <app.icon className={current ? undefined : "opacity-60"} />
      {/* Truncated here, not by the button's `span:last-child` rule, which
          the marker after it would defeat, letting the label show past the
          icon when the sidebar is collapsed. */}
      <span className="truncate">
        {app.label}
        {/* Named in the label, for the icon after it. */}
        {mark && (
          <>
            {" "}
            <span className="sr-only">{mark.label}</span>
          </>
        )}
      </span>
      {leaves && (
        // 16px, against the button's 20px icons; hidden with the label.
        <ArrowTopRightOnSquareIcon className="ml-auto size-4! opacity-60 group-data-[collapsible=icon]:hidden" />
      )}
      {mark && (
        // 16px, as the leaving mark; hidden with the label.
        <mark.Icon
          aria-hidden
          className="ml-auto size-4! opacity-60 group-data-[collapsible=icon]:hidden"
        />
      )}
    </>
  );
  // In the title too, which shows while the sidebar is collapsed.
  const title = mark
    ? mark.title
    : leaves
      ? "Opens outside the platform"
      : undefined;

  const entry = !link ? (
    // No href, so it goes nowhere; the role keeps it announced as a
    // (disabled) link.
    <a role="link" aria-disabled="true" title={title}>
      {content}
    </a>
  ) : "to" in link ? (
    <RouterNavLink to={link.to} onClick={close} title={title}>
      {content}
    </RouterNavLink>
  ) : (
    <a
      href={link.href}
      target={link.target}
      title={title}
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
 * from the Shell header), and pins the footer Apps to the bottom. While FGA is
 * unavailable it shows only the Apps that aren't gated, with a retry that
 * calls `onRetry` (by default, reloading the page).
 *
 * It lists the `unmigrated` Applications as ADR 0041 places and gates
 * them. Given its address (an `UnmigratedEntry`), one's entry leaves for it
 * and `onLeave` hears it chosen first; without one, its entry is inert.
 *
 * It marks each App whose slug is in `maintenance` as under Maintenance
 * (ADR 0048), still leading to it, where it shows the maintenance page,
 * and each other App whose slug is in `planned` as having Planned
 * Maintenance (ADR 0054). Unmigrated Applications are never marked.
 */
export function AppSidebar({
  current,
  links,
  visibleApps,
  onRetry = reload,
  unmigrated = [],
  onLeave,
  maintenance = [],
  planned = [],
}: {
  current?: AppSlug;
  links: AppLinks;
  visibleApps: VisibleApps;
  onRetry?: () => void;
  unmigrated?: readonly (UnmigratedEntry | UnmigratedApplication)[];
  onLeave?: (application: UnmigratedEntry) => void;
  maintenance?: readonly string[];
  planned?: readonly string[];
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
            maintenance={maintenance.includes(app.slug)}
            planned={planned.includes(app.slug)}
          />,
        );
      }
      for (const application of unmigrated) {
        if (application.after !== app.slug) continue;
        if (!isVisible(application, visibleApps)) continue;
        const leaves = "href" in application;
        items.push(
          <AppNavItem
            key={application.slug}
            app={application}
            link={
              leaves ? { href: application.href, target: "_top" } : undefined
            }
            current={false}
            onChoose={leaves ? () => onLeave?.(application) : undefined}
            leaves={leaves}
          />,
        );
      }
    }
    return items;
  };
  const footer = renderItems(inSidebar.filter(inFooter));

  return (
    <Sidebar collapsible="icon">
      {/*
        Same height as the Shell header, so the menu button lines up with it.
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
        Couldn’t load your Apps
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

function inFooter(app: App): boolean {
  return "placement" in app && app.placement === "footer";
}

function inHeader(app: App): boolean {
  return "placement" in app && app.placement === "header";
}

/** Whether an App has a line between it and the entries above it. */
function isSeparated(app: App): boolean {
  return "separated" in app && app.separated;
}
