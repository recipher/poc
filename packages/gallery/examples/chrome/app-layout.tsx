import { AppLayout } from "@poc/chrome/components/app-layout";
import { appSlugs } from "@poc/chrome/apps";
import type { AppSlug, UnmigratedSlug } from "@poc/chrome/apps";
import { BuildingLibraryIcon } from "@heroicons/react/20/solid";
import type { ComponentProps } from "react";
import { Opened } from "../../src/opened.tsx";

const links = Object.fromEntries(
  appSlugs.map((slug) => [slug, { href: `#${slug}` }]),
) as Record<AppSlug, { href: string }>;

/** A stand-in Unmigrated Application, as none is listed. */
const pensions = {
  slug: "pensions" as UnmigratedSlug,
  label: "Pensions",
  icon: BuildingLibraryIcon,
  after: "account",
  href: "#pensions",
} as const;

function nothing() {}

/** The navigation and the Shell header around a page, for a User who sees every App. */
function Shell(props: Partial<ComponentProps<typeof AppLayout>>) {
  return (
    <div className="-m-6">
      <AppLayout
        sidebarOpen
        user={{ id: "kenji", name: "Kenji Tanaka", email: "kenji@example.com" }}
        visibleApps={appSlugs}
        current="worker"
        links={links}
        unmigrated={[pensions]}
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
    <Shell links={{ worker: { href: "#worker" } }} unmigrated={[pensions]} />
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
