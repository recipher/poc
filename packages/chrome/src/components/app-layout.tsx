import { SidebarInset, SidebarProvider } from "@poc/ui/components/sidebar";

import type { AppSlug, UnmigratedApplication, VisibleApps } from "../apps";
import type { Theme } from "../theme";
import {
  ShellHeader,
  type ImpersonationState,
  type LiveAssistant,
  type LiveBell,
  type TopWindowUrl,
  type User,
} from "./shell-header";
import { type AppLinks, AppSidebar, type UnmigratedEntry } from "./app-sidebar";
import { type RouterLinks, RouterLinksContext } from "./router-links";

export type { AppLink, AppLinks, UnmigratedEntry } from "./app-sidebar";
export type { RouterLinks } from "./router-links";
export type { ImpersonationState, LiveAssistant, LiveBell, TopWindowUrl, User };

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
  maintenance,
  planned,
  bell,
  assistant,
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
  unmigrated?: readonly (UnmigratedEntry | UnmigratedApplication)[];
  onLeave?: (application: UnmigratedEntry) => void;
  maintenance?: readonly string[];
  planned?: readonly string[];
  bell?: LiveBell;
  assistant?: LiveAssistant;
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
          maintenance={maintenance}
          planned={planned}
        />
        <SidebarInset>
          <ShellHeader
            user={user}
            impersonation={impersonation}
            topWindowUrl={topWindowUrl}
            theme={theme}
            bell={bell}
            assistant={assistant}
            // Settings is reached from the user menu, not the sidebar.
            settings={links.settings}
          />
          {children}
        </SidebarInset>
      </SidebarProvider>
    </RouterLinksContext>
  );
}
