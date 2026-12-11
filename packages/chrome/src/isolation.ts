/**
 * What an Isolated App's root reads from the request for its navigation and
 * header (ADR 0006). No components here, so a server component, such as
 * Access's root layout, can call it as well as a React Router root loader.
 */
import type { VisibleApps } from "./apps";
import { readSidebarOpen } from "./sidebar-state";
import { readTheme, type Theme } from "./theme-script";
import type { ImpersonationState } from "./components/impersonation";
import type { Announcement } from "./components/planned-maintenance-banner";
import type { User } from "./components/user-menu";

/** What an Isolated App's root hands `ChromeInIsolation`. */
export type Isolation = {
  user: User;
  visibleApps: VisibleApps;
  sidebarOpen: boolean;
  theme?: Theme;
  impersonation?: ImpersonationState;
  planned?: PlannedInIsolation;
};

/**
 * What's planned for an Isolated App (ADR 0054), as `@poc/auth`'s
 * `plannedFor(slug)` gives it: the suite's announcement and the App's own,
 * as of `now`, when the server rendered it.
 */
export type PlannedInIsolation = {
  suite?: Announcement;
  app?: Announcement;
  now: number;
};

/**
 * For an Isolated App's root loader or layout: the User, the gated Apps
 * they see (`visibleApps`: `@poc/fga`'s `visibleApps()`, or `"unavailable"`
 * when FGA didn't answer, ADR 0036), and the sidebar's saved mode and the
 * chosen theme from the request's cookie.
 * Given the page's `impersonation` (`@poc/auth`'s `getImpersonation`: ADR
 * 0015), the header offers "Sign in as…", or, while one is running, reads
 * "<Impersonator> signed in as <User>" with only "Switch back".
 * Given what's `planned` (`@poc/auth`'s `plannedFor(slug)`: ADR 0054), it
 * shows the banner for the suite's Planned Maintenance and the App's own
 * above the page, rendered once on the server as of now and never polled,
 * since `POC_MAINTENANCE` is fixed for the process. Only in Isolation: in
 * Shell mode the Shell shows them.
 */
export function isolationData(
  request: { headers: Pick<Headers, "get"> },
  user: User,
  visibleApps: VisibleApps,
  impersonation?: ImpersonationState,
  planned?: { suite?: Announcement; app?: Announcement },
): Isolation {
  const cookie = request.headers.get("Cookie");
  return {
    user,
    visibleApps,
    sidebarOpen: readSidebarOpen(cookie),
    theme: readTheme(cookie),
    impersonation,
    ...(planned && { planned: { ...planned, now: Date.now() } }),
  };
}
