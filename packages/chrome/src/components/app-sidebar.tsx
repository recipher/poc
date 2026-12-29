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

export type AppLink = { to: string } | { href: string; target?: string };
export type AppLinks = Partial<Record<AppSlug, AppLink>>;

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
  onChoose?: () => void;
  leaves?: boolean;
  maintenance?: boolean;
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
      <app.icon className={current ? undefined : "opacity-60"} />
      {/* Truncated here, not by the button's `span:last-child` rule, which
          the marker after it would defeat, letting the label show past the
          icon when the sidebar is collapsed. */}
      <span className="truncate">
        {app.label}
        {mark && (
          <>
            {" "}
            <span className="sr-only">{mark.label}</span>
          </>
        )}
      </span>
      {leaves && (
        <ArrowTopRightOnSquareIcon className="ml-auto size-4! opacity-60 group-data-[collapsible=icon]:hidden" />
      )}
      {mark && (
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
  const renderItems = (list: readonly App[]) => {
    const items: ReactNode[] = [];
    for (const app of list) {
      if (isVisible(app, visibleApps)) {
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

function isSeparated(app: App): boolean {
  return "separated" in app && app.separated;
}
