import {
  ArrowRightStartOnRectangleIcon,
  ArrowUturnLeftIcon,
  ChevronDownIcon,
  UserCircleIcon as SettingsIcon,
  UsersIcon,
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
import { forwardRef, useState } from "react";

import type { AppLink } from "./app-sidebar";
import { useRouterLinks } from "./router-links";
import {
  type ImpersonationState,
  rememberPage,
  SignInAsDialog,
  switchBackForm,
  type TopWindowUrl,
} from "./impersonation";

export type User = { id: string; name: string; email: string };

const signOutForm = "sign-out";

/**
 * The one sign-out control both surfaces submit. It sits in the Shell header,
 * and the menu and sheet reach it through `form` because they're portaled.
 * `target="_top"` takes a Bridged Shell's sign-out out of the Bridge's frame.
 * While impersonating there's no signing out, only switching back.
 */
export function SignOutForm({
  impersonation,
  onSubmit,
}: {
  impersonation?: ImpersonationState;
  /** Called as it submits, before the window leaves. */
  onSubmit?: () => void;
}) {
  if (impersonation?.impersonator) return null;
  return (
    <form
      id={signOutForm}
      method="post"
      action="/auth/logout"
      target="_top"
      onSubmit={onSubmit}
    />
  );
}

/**
 * One of the menu's actions, as a menu item on large screens and a button
 * in the sheet on small ones.
 */
type Action = {
  label: string;
  icon: React.ReactNode;
  /** Submits this form. */
  form?: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

function RouterLink(props: React.ComponentProps<"a"> & { to: string }) {
  const { Link } = useRouterLinks();
  return <Link {...props} />;
}

/**
 * Settings' entry: a router `Link` (`to`, given `AppLayout`'s `router`), or
 * an `href` in the window its `target` names, as an App's entry in the
 * sidebar is. Without a link it's an inert `<a>`, as in another App's
 * Isolation, where Settings isn't running. Radix's `asChild` hands it the
 * item's props and ref.
 */
const SettingsLink = forwardRef<
  HTMLAnchorElement,
  { link: AppLink | undefined } & React.AnchorHTMLAttributes<HTMLAnchorElement>
>(function SettingsLink({ link, children, ...props }, ref) {
  if (!link) {
    return (
      <a ref={ref} {...props} aria-disabled="true">
        {children}
      </a>
    );
  }
  if ("to" in link) {
    return (
      <RouterLink ref={ref} to={link.to} {...props}>
        {children}
      </RouterLink>
    );
  }
  return (
    <a ref={ref} href={link.href} target={link.target} {...props}>
      {children}
    </a>
  );
});

/**
 * Who is signed in: the name opens a menu on large screens, and an
 * Account button opens a sheet on small ones. CSS shows one at a time.
 * Both start with Settings, going to `settings` (inert without it), above
 * the actions.
 *
 * Given `impersonation` (ADR 0015): offered, it adds "Sign in as…", which
 * opens a dialog of the Users to choose from. While impersonating, `user` is
 * the Impersonated User: it reads "<Impersonator> signed in as <User>", and
 * its only action is switching back, in place of signing out, to the page
 * the top window is on (`topWindowUrl`, this window's own by default).
 */
export function UserMenu({
  user,
  impersonation,
  topWindowUrl,
  settings,
}: {
  user: User;
  impersonation?: ImpersonationState;
  topWindowUrl?: TopWindowUrl;
  settings?: AppLink;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [signInAsOpen, setSignInAsOpen] = useState(false);
  const impersonator = impersonation?.impersonator;
  const who = impersonator
    ? `${impersonator.name} signed in as ${user.name}`
    : user.name;
  // One span, so the flex trigger keeps it as one run of text: only the
  // names take the trigger's and title's weight.
  const whoLabel = impersonator ? (
    <span>
      {impersonator.name} <span className="font-normal">signed in as</span>{" "}
      {user.name}
    </span>
  ) : (
    user.name
  );

  const actions: Action[] = impersonator
    ? [
        {
          label: `Switch back to ${impersonator.name}`,
          icon: <ArrowUturnLeftIcon />,
          form: switchBackForm,
          onClick: rememberPage(topWindowUrl),
        },
      ]
    : [
        ...(impersonation?.offered
          ? [
              {
                label: "Sign in as…",
                icon: <UsersIcon />,
                onClick: () => {
                  setSheetOpen(false);
                  setSignInAsOpen(true);
                },
              },
            ]
          : []),
        {
          label: "Sign out",
          icon: <ArrowRightStartOnRectangleIcon />,
          form: signOutForm,
        },
      ];

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer max-md:hidden"
          >
            {whoLabel}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel className="font-normal text-muted-foreground">
            {user.email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            asChild
            disabled={!settings}
            className={settings ? "cursor-pointer" : undefined}
          >
            <SettingsLink link={settings}>
              <SettingsIcon />
              Settings
            </SettingsLink>
          </DropdownMenuItem>
          {actions.map(({ label, icon, form, onClick }) => (
            <DropdownMenuItem key={label} asChild className="cursor-pointer">
              <button
                type={form ? "submit" : "button"}
                form={form}
                onClick={onClick}
                className="w-full"
              >
                {icon}
                {label}
              </button>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer md:hidden"
            aria-label={`Account: ${who}`}
          >
            <UserCircleIcon className="size-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="w-72">
          <SheetHeader>
            <SheetTitle>{whoLabel}</SheetTitle>
            <SheetDescription>{user.email}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-2 px-4">
            {settings ? (
              <Button
                asChild
                variant="outline"
                className="w-full cursor-pointer"
              >
                <SettingsLink
                  link={settings}
                  onClick={() => setSheetOpen(false)}
                >
                  <SettingsIcon />
                  Settings
                </SettingsLink>
              </Button>
            ) : (
              <Button variant="outline" className="w-full" disabled>
                <SettingsIcon />
                Settings
              </Button>
            )}
            {actions.map(({ label, icon, form, onClick }) => (
              <Button
                key={label}
                type={form ? "submit" : "button"}
                form={form}
                onClick={onClick}
                variant="outline"
                className="w-full cursor-pointer"
              >
                {icon}
                {label}
              </Button>
            ))}
          </div>
        </SheetContent>
      </Sheet>
      {impersonation?.offered && (
        <SignInAsDialog open={signInAsOpen} onOpenChange={setSignInAsOpen} />
      )}
    </>
  );
}
