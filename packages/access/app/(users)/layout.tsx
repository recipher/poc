"use client";

import { PlusIcon } from "@heroicons/react/16/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { AdministratorBadge } from "../components/administrator-badge";
import { BlockedBadge } from "../components/blocked-badge";
import { RemoveAdministratorEmail } from "../components/remove-administrator-email";
import { usersQuery } from "../lib/queries";
import { useListSearch, useSelectedId } from "../lib/search";
import {
  displayName,
  type ListedUser,
  searchFor,
  userHref,
} from "../lib/users";

/**
 * The list of Users beside the one selected, if any, or the Invite page, as
 * in the other Apps. Narrow, it shows only one of them: the list at `/`,
 * the pane beside it anywhere else (`/users/<id>`, `/users/new`). The
 * filter, All or Administrators, search, page and size
 * (`?administrators=1&q=&page=&size=`, 10 to a page unless it says) live in
 * the address, so in the Shell URL too, follow the selection, and survive a
 * reload, Back and Forward. A page past the end shows the last.
 * Administrators carry a badge; the Administrators view ends with their
 * emails that have no User yet, each with only Remove. Access's App header
 * heads it all, with Invite user as its action, kept while the Invite page
 * is open, and the list column starts at its line with the search box, the
 * filter below it.
 */
export default function UsersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { search, ...listSearch } = useListSearch();
  const { administrators, q } = listSearch;
  const selected = useSelectedId();
  const pathname = usePathname();
  const router = useRouter();
  const { data, error } = useQuery(usersQuery(listSearch));
  const paneOpen = pathname !== "/";

  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Access"
        action={
          <Button size="sm" asChild>
            <Link href={`/users/new${search}`}>
              <PlusIcon aria-hidden className="size-4" />
              Invite user
            </Link>
          </Button>
        }
      />
      {/* The column starts at the line, its divider running from it down. */}
      <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
        <section
          aria-label="Users"
          className={cn(
            "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
            paneOpen && "hidden",
          )}
        >
          <SearchInput
            label="Search Users"
            placeholder="Name or email"
            value={q}
            // Each search starts at its first page, keeps the size and the
            // User selected open, and replaces the history entry, so each
            // keystroke isn't a step back.
            onSearch={(query) =>
              router.replace(
                pathname +
                  searchFor({ ...listSearch, q: query.trim(), page: 1 }),
                { scroll: false },
              )
            }
          />
          {/* Each view starts at its first page, keeping the search, size
              and the User selected open. */}
          <div
            role="group"
            aria-label="Show"
            className="flex gap-1 rounded-md bg-muted p-1 text-sm"
          >
            {[
              { label: "All", value: false },
              { label: "Administrators", value: true },
            ].map(({ label, value }) => (
              <Link
                key={label}
                href={
                  pathname +
                  searchFor({ ...listSearch, administrators: value, page: 1 })
                }
                scroll={false}
                aria-current={administrators === value ? "page" : undefined}
                className={cn(
                  "flex-1 rounded px-2 py-1 text-center text-muted-foreground hover:text-foreground",
                  administrators === value &&
                    "bg-background text-foreground shadow-sm",
                )}
              >
                {label}
              </Link>
            ))}
          </div>
          {error ? (
            <p role="alert" className="text-destructive">
              Couldn’t load Users: {error.message}
            </p>
          ) : !data ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading Users…
            </p>
          ) : data.users.length === 0 && data.emails.length === 0 ? (
            administrators && !q ? (
              <p className="text-sm text-muted-foreground">
                No Administrators.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                No {administrators ? "Administrators" : "Users"} match{" "}
                <strong className="font-semibold text-foreground">{q}</strong>.
              </p>
            )
          ) : (
            <>
              <ul className="flex flex-col gap-1">
                {data.users.map((user) => (
                  <li key={user.id}>
                    <UserLink
                      user={user}
                      search={search}
                      active={user.id === selected}
                    />
                  </li>
                ))}
                {/* FGA holds these, Auth0 doesn't: no User's page to link to. */}
                {data.emails.map((email) => (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{email}</span>
                      <span className="text-sm text-muted-foreground">
                        No User yet
                      </span>
                    </span>
                    <RemoveAdministratorEmail
                      email={email}
                      canManage={data.canManageAdministrators ?? false}
                    />
                  </li>
                ))}
              </ul>
              {/* Previous and Next are steps in the history that keep the
                path, so the User selected stays open, and don't scroll. */}
              <Pager
                page={data.page}
                pages={data.pages}
                href={(to) => pathname + searchFor({ ...listSearch, page: to })}
                renderLink={(props) => <Link scroll={false} {...props} />}
              />
            </>
          )}
        </section>
        <section
          aria-label="Selected User"
          className={cn("min-w-0 flex-1 py-6 md:block", !paneOpen && "hidden")}
        >
          {children}
        </section>
      </main>
    </div>
  );
}

function UserLink({
  user,
  search,
  active,
}: {
  user: ListedUser;
  search: string;
  active: boolean;
}) {
  return (
    <Link
      href={userHref(user.id, search)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted",
        active && "bg-muted",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{displayName(user)}</span>
        {/* Shown once: without a name, it's what the User is called. */}
        {user.name && (
          <span className="truncate text-sm text-muted-foreground">
            {user.email}
          </span>
        )}
      </span>
      <span className="flex shrink-0 gap-1">
        {user.administrator && <AdministratorBadge />}
        {user.blocked && <BlockedBadge />}
      </span>
    </Link>
  );
}
