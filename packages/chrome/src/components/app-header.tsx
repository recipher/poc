import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import { SignOutForm, type User, UserMenu } from "./user-menu";

export type { User };

/**
 * The header: menu button (small screens), logo, and the User menu. Without
 * `canSignOut` (an Isolated App, until it has its own `/auth/logout`), the
 * menu and sheet show who is signed in but offer no Sign out.
 */
export function AppHeader({
  user,
  canSignOut = true,
}: {
  user: User;
  canSignOut?: boolean;
}) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      {canSignOut && <SignOutForm />}
      <UserMenu user={user} canSignOut={canSignOut} />
    </header>
  );
}
