/**
 * What an Isolated App's root reads from the request for its navigation and
 * header (ADR 0006). No components here, so a server component, such as
 * Access's root layout, can call it as well as a React Router root loader.
 */
import { readSidebarOpen } from "./sidebar-state";
import { readTheme, type Theme } from "./theme-script";
import type { ImpersonationState } from "./components/impersonation";
import type { User } from "./components/user-menu";

/** What an Isolated App's root hands `ChromeInIsolation`. */
export type Isolation = {
  user: User;
  roles: readonly string[];
  sidebarOpen: boolean;
  theme?: Theme;
  impersonation?: ImpersonationState;
};

/**
 * For an Isolated App's root loader or layout: the User and their roles, and
 * the sidebar's saved mode and the chosen theme from the request's cookie.
 * Given the page's `impersonation` (`@poc/auth`'s `getImpersonation`: ADR
 * 0015), the header offers "Sign in as…", or, while one is running, reads
 * "<Impersonator> signed in as <User>" with only "Switch back".
 */
export function isolationData(
  request: { headers: Pick<Headers, "get"> },
  user: User & { roles: readonly string[] },
  impersonation?: ImpersonationState,
): Isolation {
  const cookie = request.headers.get("Cookie");
  return {
    user,
    roles: user.roles,
    sidebarOpen: readSidebarOpen(cookie),
    theme: readTheme(cookie),
    impersonation,
  };
}
