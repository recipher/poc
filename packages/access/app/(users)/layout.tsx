"use client";

import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { CouldntLoad, NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { ListAndDetail, type ListRow } from "@poc/ui/patterns/list-and-detail";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AdministratorBadge } from "../components/administrator-badge";
import { BlockedBadge } from "../components/blocked-badge";
import { RemoveAdministratorEmail } from "../components/remove-administrator-email";
import { administratorNoun, userNoun } from "../lib/noun";
import { useUsers } from "../lib/queries";
import { useAskedList, useSelectedId } from "../lib/search";
import {
  displayName,
  listHref,
  searchFor,
  userHref,
  type UserPage,
} from "../lib/users";

export default function UsersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { asked, search, change } = useAskedList();
  const selected = useSelectedId();
  const pathname = usePathname();
  const users = useUsers(asked);
  const { data } = users;
  const loading = users.isPlaceholderData;
  // What the rows are, which while they load isn't what was asked for.
  const shown = data?.answers ?? asked;
  const noun = shown.administrators ? administratorNoun : userNoun;
  // Each view starts at its first page, keeping the search, size and the User
  // selected open.
  const viewHref = (administrators: boolean) =>
    pathname + searchFor({ ...asked, administrators, page: 1 });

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
      <ListAndDetail
        noun={userNoun}
        shows={
          pathname === "/"
            ? "list"
            : pathname === "/users/new"
              ? "form"
              : "record"
        }
        selected={selected}
        backHref={listHref(search)}
        views={
          <ViewSwitch
            label="Show"
            current={asked.administrators ? "administrators" : "all"}
            views={[
              { value: "all", label: "All", href: viewHref(false) },
              {
                value: "administrators",
                label: "Administrators",
                href: viewHref(true),
              },
            ]}
            renderLink={(props) => <Link scroll={false} {...props} />}
            fill
          />
        }
        search={{
          query: asked.q,
          onSearch: (typed) => change({ q: typed.trim() }),
          placeholder: "Name or email",
        }}
        rows={
          data
            ? rowsOf(data, search)
            : users.isError
              ? []
              : { count: asked.size, details: 1 }
        }
        loading={loading}
        empty={
          !data ? (
            <CouldntLoad
              noun={userNoun}
              retrying={users.isFetching}
              onRetry={() => void users.refetch()}
            />
          ) : shown.q ? (
            <NoMatch
              noun={noun}
              query={shown.q}
              onClear={() => change({ q: "" })}
            />
          ) : (
            <NothingYet icon={UsersIcon} noun={noun} />
          )
        }
        paging={
          data && {
            page: data.page,
            // Only while it loads: an address past the last page shows the last.
            asked: loading ? asked.page : data.page,
            pages: data.pages,
            size: shown.size,
            total: data.total,
            href: (to) => pathname + searchFor({ ...asked, page: to }),
          }
        }
        renderLink={(props, { keepScroll }) => (
          <Link scroll={!keepScroll} {...props} />
        )}
      >
        {children}
      </ListAndDetail>
    </div>
  );
}

function rowsOf(
  { users, emails, canManageAdministrators = false }: UserPage,
  search: string,
): ListRow[] {
  return [
    ...users.map((user) => ({
      id: user.id,
      href: userHref(user.id, search),
      title: displayName(user),
      // Shown once: without a name, it's what the User is called.
      details: user.name ? [user.email] : [],
      badges: (user.administrator || user.blocked) && (
        <>
          {user.administrator && <AdministratorBadge />}
          {user.blocked && <BlockedBadge />}
        </>
      ),
    })),
    // FGA holds these, Auth0 doesn't: no User's page to link to.
    ...emails.map((email) => ({
      id: email,
      title: email,
      details: ["No User yet"],
      badges: (
        <RemoveAdministratorEmail
          email={email}
          canManage={canManageAdministrators}
        />
      ),
    })),
  ];
}
