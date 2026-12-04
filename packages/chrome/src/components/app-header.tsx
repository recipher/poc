import type { Theme } from "../theme";
import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import { ThemeToggle } from "./theme-toggle";
import { SignOutForm, type User, UserMenu } from "./user-menu";

export type { User };

/**
 * The header bar. `theme` is the chosen theme the server read (`readTheme`),
 * for the toggle's server-rendered icon.
 */
export function AppHeader({ user, theme }: { user: User; theme?: Theme }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      <SignOutForm />
      <ThemeToggle theme={theme} />
      <UserMenu user={user} />
    </header>
  );
}
