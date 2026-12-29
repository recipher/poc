/**
 * What an Isolated App's root reads from the request for its navigation and
 * Shell header (ADR 0006). No components here, so a server component, such as
 * Access's root layout, can call it as well as a React Router root loader.
 */
import type { VisibleApps } from "./apps";
import type { PlannedFor } from "./planned-maintenance";
import { readSidebarOpen } from "./sidebar-state";
import { readTheme, type Theme } from "./theme-script";
import type { ImpersonationState } from "./components/impersonation";
import type { User } from "./components/user-menu";

export type Isolation = {
  user: User;
  visibleApps: VisibleApps;
  sidebarOpen: boolean;
  theme?: Theme;
  impersonation?: ImpersonationState;
  planned?: PlannedInIsolation;
};

/**
 * Planned Maintenance for an Isolated App (ADR 0054), stamped with `now` at
 * server render and never polled since `POC_MAINTENANCE` is fixed for the process.
 */
export type PlannedInIsolation = PlannedFor & { now: number };

export function isolationData(
  request: { headers: Pick<Headers, "get"> },
  user: User,
  visibleApps: VisibleApps,
  impersonation?: ImpersonationState,
  planned?: PlannedFor,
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
