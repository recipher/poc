/* eslint-disable react-refresh/only-export-components -- prototype */
/**
 * PROTOTYPE, throwaway: answers "How does the Shell show the User and its
 * sign-out?" (recipher/poc#11). Four variants on every Shell page, switchable
 * with `?variant=A|B|C|D` and the floating bar at the bottom.
 *
 * - A: header avatar. Initials at the header's right open a menu.
 * - B: sidebar footer. Initials, name and email at the foot of the sidebar
 *   (initials alone when collapsed, in the drawer on small screens).
 * - C: no avatar. The name at the header's right opens a menu; on small
 *   screens a User icon opens a sheet from the right.
 * - D: no menu. Name, email and a Sign out button sit in the header; on small
 *   screens they move to the foot of the navigation drawer.
 */
import { Avatar, AvatarFallback } from "@poc/ui/components/avatar";
import { Button } from "@poc/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@poc/ui/components/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@poc/ui/components/sheet";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@poc/ui/components/sidebar";
import {
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
  ChevronUpDownIcon,
} from "@heroicons/react/16/solid";
import { UserCircleIcon } from "@heroicons/react/20/solid";

export type User = { id: string; name: string; email: string };
export type Variant = "A" | "B" | "C" | "D";
export const variants: { key: Variant; name: string }[] = [
  { key: "A", name: "Header avatar" },
  { key: "B", name: "Sidebar footer" },
  { key: "C", name: "Name, no avatar" },
  { key: "D", name: "No menu" },
];

const signOutForm = "sign-out";

/** The real control: a top-level POST, so it leaves any Bridge's frame too. */
export function SignOutForm() {
  return (
    <form id={signOutForm} method="post" action="/auth/logout" target="_top" />
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    parts[0][0] + (parts.length > 1 ? parts.at(-1)![0] : "")
  ).toUpperCase();
}

function Initials({ user, className }: { user: User; className?: string }) {
  return (
    <Avatar className={className}>
      <AvatarFallback>{initials(user.name)}</AvatarFallback>
    </Avatar>
  );
}

function SignOutItem() {
  return (
    <DropdownMenuItem asChild>
      <button type="submit" form={signOutForm} className="w-full">
        <ArrowRightStartOnRectangleIcon />
        Sign out
      </button>
    </DropdownMenuItem>
  );
}

function UserLabel({ user }: { user: User }) {
  return (
    <DropdownMenuLabel className="flex flex-col font-normal">
      <span className="font-medium text-foreground">{user.name}</span>
      <span className="text-muted-foreground">{user.email}</span>
    </DropdownMenuLabel>
  );
}

// A: header avatar ----------------------------------------------------------

function HeaderAvatar({ user }: { user: User }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto rounded-full"
          aria-label={`Account: ${user.name}`}
        >
          <Initials user={user} className="size-7" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <UserLabel user={user} />
        <DropdownMenuSeparator />
        <SignOutItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// B: sidebar footer ---------------------------------------------------------

function SidebarUser({ user }: { user: User }) {
  const { isMobile } = useSidebar();
  return (
    <SidebarFooter>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                className="group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:p-1!"
              >
                <Initials user={user} className="size-8" />
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {user.email}
                  </span>
                </div>
                <ChevronUpDownIcon className="ml-auto size-4" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={isMobile ? "top" : "right"}
              align="end"
              className="min-w-56"
            >
              <UserLabel user={user} />
              <DropdownMenuSeparator />
              <SignOutItem />
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  );
}

// C: name, no avatar --------------------------------------------------------

function HeaderName({ user }: { user: User }) {
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="ml-auto max-md:hidden">
            {user.name}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel className="font-normal text-muted-foreground">
            {user.email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <SignOutItem />
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto md:hidden"
            aria-label={`Account: ${user.name}`}
          >
            <UserCircleIcon className="size-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="w-72">
          <SheetHeader>
            <SheetTitle>{user.name}</SheetTitle>
            <SheetDescription>{user.email}</SheetDescription>
          </SheetHeader>
          <div className="px-4">
            <Button
              type="submit"
              form={signOutForm}
              variant="outline"
              className="w-full"
            >
              <ArrowRightStartOnRectangleIcon />
              Sign out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

// D: no menu ----------------------------------------------------------------

function HeaderInline({ user }: { user: User }) {
  return (
    <div className="ml-auto flex items-center gap-3 max-md:hidden">
      <div className="text-right text-xs leading-tight">
        <div className="font-medium">{user.name}</div>
        <div className="text-muted-foreground">{user.email}</div>
      </div>
      <Button type="submit" form={signOutForm} variant="outline" size="sm">
        Sign out
      </Button>
    </div>
  );
}

function DrawerFooter({ user }: { user: User }) {
  const { isMobile } = useSidebar();
  if (!isMobile) return null;
  return (
    <SidebarFooter className="gap-3 border-t border-sidebar-border p-4">
      <div className="text-sm leading-tight">
        <div className="font-medium">{user.name}</div>
        <div className="text-muted-foreground">{user.email}</div>
      </div>
      <Button type="submit" form={signOutForm} variant="outline">
        <ArrowRightStartOnRectangleIcon />
        Sign out
      </Button>
    </SidebarFooter>
  );
}

// Slots ---------------------------------------------------------------------

/** What the variant puts at the header's right. */
export function HeaderUser({
  user,
  variant,
}: {
  user: User;
  variant: Variant;
}) {
  if (variant === "A") return <HeaderAvatar user={user} />;
  if (variant === "C") return <HeaderName user={user} />;
  if (variant === "D") return <HeaderInline user={user} />;
  return null;
}

/** What the variant puts at the sidebar's foot. */
export function SidebarUserSlot({
  user,
  variant,
}: {
  user: User;
  variant: Variant;
}) {
  if (variant === "B") return <SidebarUser user={user} />;
  if (variant === "D") return <DrawerFooter user={user} />;
  return null;
}
