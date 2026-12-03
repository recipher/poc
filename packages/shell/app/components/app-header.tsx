import { Logo } from "./logo";
import { MenuButton } from "./menu-button";
import {
  HeaderUser,
  SignOutForm,
  type User,
  type Variant,
} from "./user-menu.prototype";

export type { User };

export function AppHeader({ user, variant }: { user: User; variant: Variant }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      <SignOutForm />
      <HeaderUser user={user} variant={variant} />
    </header>
  );
}
