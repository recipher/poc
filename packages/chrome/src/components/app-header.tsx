import { ChatBubbleOvalLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";

import type { Theme } from "../theme";
import {
  type ImpersonationState,
  ImpersonationForms,
  type TopWindowUrl,
} from "./impersonation";
import type { AppLink } from "./app-sidebar";
import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import { type LiveBell, NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import { SignOutForm, type User, UserMenu } from "./user-menu";

export type { ImpersonationState, LiveBell, TopWindowUrl, User };

/**
 * The header bar. `theme` is the chosen theme the server read (`readTheme`),
 * for the toggle's server-rendered icon. `impersonation` is the page's
 * Impersonation (ADR 0015), when the package has one to offer or honour:
 * while one is running, `user` is the Impersonated User, and switching back
 * returns the top window to `topWindowUrl` (this window's own by default).
 * `bell` is the User's live Notification bell; without one (as in
 * Isolation) the bell is drawn but inert. `settings` is where the user
 * menu's Settings item goes; without it the item is inert.
 */
export function AppHeader({
  user,
  impersonation,
  topWindowUrl,
  theme,
  bell,
  settings,
  assistant,
  assistantBar,
}: {
  user: User;
  impersonation?: ImpersonationState;
  topWindowUrl?: TopWindowUrl;
  theme?: Theme;
  bell?: LiveBell;
  settings?: AppLink;
  /** PROTOTYPE (#398): the Assistant's button; inert without one, as in Isolation. */
  assistant?: React.ReactNode;
  /** PROTOTYPE (#398): an Assistant bar for the middle of the header. */
  assistantBar?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      <SignOutForm impersonation={impersonation} />
      <ImpersonationForms impersonation={impersonation} />
      {assistantBar}
      <ThemeToggle theme={theme} />
      {assistant === undefined && !assistantBar ? (
        <Button variant="ghost" size="icon-sm" disabled aria-label="Assistant">
          <ChatBubbleOvalLeftIcon className="size-5" />
        </Button>
      ) : (
        assistant
      )}
      <NotificationBell bell={bell} />
      <UserMenu
        user={user}
        impersonation={impersonation}
        topWindowUrl={topWindowUrl}
        settings={settings}
      />
    </header>
  );
}
