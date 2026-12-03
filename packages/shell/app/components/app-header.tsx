import { Logo } from "./logo";
import { MenuButton } from "./menu-button";

export type User = { name: string };

export function AppHeader({ user }: { user: User }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
      {/* On desktop the menu button lives in the sidebar; on mobile the sidebar is hidden. */}
      <MenuButton className="md:hidden" />
      <Logo />
      <span className="font-semibold">POC</span>
      <span className="ml-auto text-sm text-muted-foreground">{user.name}</span>
    </header>
  );
}
