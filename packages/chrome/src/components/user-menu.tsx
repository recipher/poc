import {
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
} from "@heroicons/react/16/solid";
import { UserCircleIcon } from "@heroicons/react/20/solid";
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

export type User = { id: string; name: string; email: string };

const signOutForm = "sign-out";

/**
 * The one sign-out control both surfaces submit. It sits in the header,
 * and the menu and sheet reach it through `form` because they're portaled.
 * `target="_top"` takes a Bridged Shell's sign-out out of the Bridge's frame.
 */
export function SignOutForm() {
  return (
    <form id={signOutForm} method="post" action="/auth/logout" target="_top" />
  );
}

/**
 * Who is signed in: the name opens a menu on large screens, and an
 * Account button opens a sheet on small ones. CSS shows one at a time.
 * Each offers Sign out only with `canSignOut`, which needs `SignOutForm`.
 */
export function UserMenu({
  user,
  canSignOut = true,
}: {
  user: User;
  canSignOut?: boolean;
}) {
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto cursor-pointer max-md:hidden"
          >
            {user.name}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel className="font-normal text-muted-foreground">
            {user.email}
          </DropdownMenuLabel>
          {canSignOut && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className="cursor-pointer">
                <button type="submit" form={signOutForm} className="w-full">
                  <ArrowRightStartOnRectangleIcon />
                  Sign out
                </button>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto cursor-pointer md:hidden"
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
          {canSignOut && (
            <div className="px-4">
              <Button
                type="submit"
                form={signOutForm}
                variant="outline"
                className="w-full cursor-pointer"
              >
                <ArrowRightStartOnRectangleIcon />
                Sign out
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
