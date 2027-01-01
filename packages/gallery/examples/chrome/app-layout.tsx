import { AppLayout } from "@poc/chrome/components/app-layout";
import { appSlugs, unmigratedApplications } from "@poc/chrome/apps";
import type { AppSlug } from "@poc/chrome/apps";
import type { ComponentProps } from "react";
import { Opened } from "../../src/opened.tsx";

const links = Object.fromEntries(
  appSlugs.map((slug) => [slug, { href: `#${slug}` }]),
) as Record<AppSlug, { href: string }>;

const payroll = { ...unmigratedApplications[0], href: "#payroll" };

function nothing() {}

/** The navigation and the Shell header around a page, for a User who sees every App. */
function Shell(props: Partial<ComponentProps<typeof AppLayout>>) {
  return (
    <div className="-m-6">
      <AppLayout
        sidebarOpen
        user={{ id: "kenji", name: "Kenji Tanaka", email: "kenji@example.com" }}
        visibleApps={[...appSlugs, "payroll"]}
        current="worker"
        links={links}
        unmigrated={[payroll]}
        onRetry={nothing}
        {...props}
      >
        <p className="p-6">The App’s page.</p>
      </AppLayout>
    </div>
  );
}

export function NavigationOpen() {
  return <Shell />;
}

export function NavigationCollapsed() {
  return <Shell sidebarOpen={false} />;
}

/** Time is under Maintenance, and Files has some planned. */
export function Maintenance() {
  return <Shell maintenance={["time"]} planned={["files"]} />;
}

/** In Isolation: only the current App leads anywhere. */
export function LinksThatGoNowhere() {
  return (
    <Shell
      links={{ worker: { href: "#worker" } }}
      unmigrated={unmigratedApplications}
    />
  );
}

export function FewApps() {
  return <Shell visibleApps={["worker"]} />;
}

export function AppsUnavailable() {
  return <Shell visibleApps="unavailable" current="home" />;
}

export function ClosedOnAPhone() {
  return <Shell />;
}

export function NavigationOpenOnAPhone() {
  return (
    <Opened button="[aria-label='Toggle navigation']">
      <Shell />
    </Opened>
  );
}
