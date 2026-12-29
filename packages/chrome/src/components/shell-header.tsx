import type { Theme } from "../theme";
import {
  type ImpersonationState,
  ImpersonationForms,
  type TopWindowUrl,
} from "./impersonation";
import type { AppLink } from "./app-sidebar";
import { AssistantButton, type LiveAssistant } from "./assistant-button";
import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import { type LiveBell, NotificationBell } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";
import { SignOutForm, type User, UserMenu } from "./user-menu";

export type { ImpersonationState, LiveAssistant, LiveBell, TopWindowUrl, User };

export function ShellHeader({
  user,
  impersonation,
  topWindowUrl,
  theme,
  bell,
  assistant,
  settings,
}: {
  user: User;
  impersonation?: ImpersonationState;
  topWindowUrl?: TopWindowUrl;
  theme?: Theme;
  bell?: LiveBell;
  assistant?: LiveAssistant;
  settings?: AppLink;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">Pock</span>
      <SignOutForm
        impersonation={impersonation}
        onSubmit={assistant?.onSignOut}
      />
      <ImpersonationForms impersonation={impersonation} />
      <ThemeToggle theme={theme} />
      <AssistantButton assistant={assistant} />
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
