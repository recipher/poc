"use client";

import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { BlockedBadge } from "../components/blocked-badge";
import { usersQuery } from "../lib/queries";
import { useListSearch, useSelectedId } from "../lib/search";
import {
  displayName,
  searchFor,
  userHref,
  type UserDetails,
} from "../lib/users";

/**
 * The list of Users beside the one selected, if any, or the Invite page, as
 * in the other Apps. Narrow, it shows only one of them: the list at `/`,
 * the pane beside it anywhere else (`/users/<id>`, `/users/new`). The
 * search, page and size (`?q=&page=&size=`, 10 to a page unless it says)
 * live in the address, so in the Shell URL too, follow the selection, and
 * survive a reload, Back and Forward. A page past the end shows the last.
 */
export default function UsersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { search, ...listSearch } = useListSearch();
  const { q } = listSearch;
  const selected = useSelectedId();
  const pathname = usePathname();
  const router = useRouter();
  const { data, error } = useQuery(usersQuery(listSearch));
  const paneOpen = pathname !== "/";

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="users-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          paneOpen && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="users-heading" className="text-2xl font-semibold">
            Users
          </h1>
          <Button size="sm" asChild>
            <Link href={`/users/new${search}`}>
              <PlusIcon aria-hidden className="size-4" />
              Invite
            </Link>
          </Button>
        </header>
        <SearchInput
          label="Search Users"
          placeholder="Name or email"
          value={q}
          // Each search starts at its first page, keeps the size and the
          // User selected open, and replaces the history entry, so each
          // keystroke isn't a step back.
          onSearch={(query) =>
            router.replace(
              pathname + searchFor({ ...listSearch, q: query.trim(), page: 1 }),
              { scroll: false },
            )
          }
        />
        {error ? (
          <p role="alert" className="text-destructive">
            Couldn’t load Users: {error.message}
          </p>
        ) : !data ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading Users…
          </p>
        ) : data.users.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No Users match{" "}
            <strong className="font-semibold text-foreground">{q}</strong>.
          </p>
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
        className={cn("min-w-0 flex-1 md:block", !paneOpen && "hidden")}
      >
        {children}
      </section>
    </main>
  );
}

function UserLink({
  user,
  search,
  active,
}: {
  user: UserDetails;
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
      {user.blocked && <BlockedBadge />}
    </Link>
  );
}
