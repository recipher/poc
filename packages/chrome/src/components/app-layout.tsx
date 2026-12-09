import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import type { AppSlug, UnmigratedApplication, VisibleApps } from "../apps";
import type { Theme } from "../theme";
import {
  AppHeader,
  type ImpersonationState,
  type LiveBell,
  type TopWindowUrl,
  type User,
} from "./app-header";
import { type AppLinks, AppSidebar } from "./app-sidebar";
import { type RouterLinks, RouterLinksContext } from "./router-links";

export type { AppLink, AppLinks } from "./app-sidebar";
export type { RouterLinks } from "./router-links";
export type { ImpersonationState, LiveBell, TopWindowUrl, User };

/**
 * The navigation and header around a page, from plain props: the User (the
 * Impersonated User, while `impersonation` has an Impersonator) and the
 * gated Apps they see, `visibleApps` (`@poc/fga`'s `visibleApps()`, or
 * `"unavailable"`, when the sidebar offers `onRetry`), the
 * App being shown (if any), where each App's entry goes, whether the
 * sidebar starts in full mode (`readSidebarOpen`), and the chosen theme
 * (`readTheme`), for the theme toggle's server-rendered icon. Switching
 * back from an Impersonation returns the top window to `topWindowUrl`, this
 * window's own by default. `bell` is the User's live Notification bell,
 * inert without one. The user menu's Settings item goes where `links`
 * sends Settings' entry, and is inert without one. A `to` link is drawn
 * with `router`'s `NavLink` or `Link`, so it needs `router`; an App whose
 * links are all `href`s leaves it out and ships no router. The sidebar lists the
 * `unmigrated` Applications below the Apps, telling `onLeave` when one is
 * chosen.
 */
export function AppLayout({
  sidebarOpen,
  user,
  impersonation,
  topWindowUrl,
  visibleApps,
  onRetry,
  theme,
  current,
  links,
  router,
  unmigrated,
  onLeave,
  bell,
  assistant,
  assistantBar,
  children,
}: {
  sidebarOpen: boolean;
  user: User;
  impersonation?: ImpersonationState;
  topWindowUrl?: TopWindowUrl;
  visibleApps: VisibleApps;
  onRetry?: () => void;
  theme?: Theme;
  current?: AppSlug;
  links: AppLinks;
  router?: RouterLinks;
  unmigrated?: readonly UnmigratedApplication[];
  onLeave?: (application: UnmigratedApplication) => void;
  bell?: LiveBell;
  /** PROTOTYPE (#398) */
  assistant?: React.ReactNode;
  /** PROTOTYPE (#398) */
  assistantBar?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <RouterLinksContext value={router}>
      <SidebarProvider
        defaultOpen={sidebarOpen}
        // Wide enough for the 40px nav buttons and the group's 8px padding.
        style={{ "--sidebar-width-icon": "3.5rem" } as React.CSSProperties}
      >
        <AppSidebar
          current={current}
          links={links}
          visibleApps={visibleApps}
          onRetry={onRetry}
          unmigrated={unmigrated}
          onLeave={onLeave}
        />
        <SidebarInset>
          <AppHeader
            user={user}
            impersonation={impersonation}
            topWindowUrl={topWindowUrl}
            theme={theme}
            bell={bell}
            assistant={assistant}
            assistantBar={assistantBar}
            // Settings is reached from the user menu, not the sidebar.
            settings={links.settings}
          />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </RouterLinksContext>
  );
}
