import type { Theme } from "../theme";
import { type ImpersonationState, ImpersonationForms } from "./impersonation";
import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import { ThemeToggle } from "./theme-toggle";
import { SignOutForm, type User, UserMenu } from "./user-menu";

export type { ImpersonationState, User };

/**
 * The header bar. `theme` is the chosen theme the server read (`readTheme`),
 * for the toggle's server-rendered icon. `impersonation` is the page's
 * Impersonation (ADR 0015), when the package has one to offer or honour:
 * while one is running, `user` is the Impersonated User.
 */
export function AppHeader({
  user,
  impersonation,
  theme,
}: {
  user: User;
  impersonation?: ImpersonationState;
  theme?: Theme;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      <SignOutForm impersonation={impersonation} />
      <ImpersonationForms impersonation={impersonation} />
      <ThemeToggle theme={theme} />
      <UserMenu user={user} impersonation={impersonation} />
    </header>
  );
}
