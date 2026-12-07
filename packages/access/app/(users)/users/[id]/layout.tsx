"use client";

import { TabBar } from "@poc/ui/components/tab-bar";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

import { ApiError } from "../../../lib/api";
import { useUser } from "../../../lib/queries";
import { useListSearch, userIdOf } from "../../../lib/search";
import { displayName, signInsHref, userHref } from "../../../lib/users";
import { AllUsersLink } from "../../../components/all-users-link";
import { Block, Unblock } from "../../../components/block";
import { BlockedBadge } from "../../../components/blocked-badge";

/**
 * One User, beside the list: `/users/<user_id>`, its own address, so it can
 * be shared. Fetches them, starting from what the list already has, and
 * heads their page with their name, a Blocked badge and Block or Unblock,
 * and the tabs, Details at `/users/<id>` and Sign-ins at
 * `/users/<id>/sign-ins`, each keeping the list's search, above the tab
 * inside it. Says so if there's no such User
 * or they couldn't be loaded, in place of that page.
 */
export default function SelectedUserLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const id = userIdOf(useParams<{ id: string }>().id);
  const { search } = useListSearch();
  const { data: user, error } = useUser(id);
  // Next gives the path as the address has it, the id encoded, so the tab
  // is told by its last segment rather than by the whole path.
  const onSignIns = usePathname().endsWith("/sign-ins");

  return (
    <article className="flex flex-col gap-4">
      <title>{user ? displayName(user) : "Users"}</title>
      <AllUsersLink search={search} />
      {error ? (
        error instanceof ApiError && error.status === 404 ? (
          <>
            <h2 className="text-xl font-semibold">No such User</h2>
            <p className="text-muted-foreground">
              There’s no User with the id {id}.
            </p>
          </>
        ) : (
          <p role="alert" className="text-destructive">
            Couldn’t load this User: {error.message}
          </p>
        )
      ) : !user ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the User…
        </p>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{displayName(user)}</h2>
              {user.blocked && <BlockedBadge />}
            </div>
            {user.blocked ? <Unblock user={user} /> : <Block user={user} />}
          </header>
          <TabBar
            label="User"
            tabs={[
              {
                label: "Details",
                href: userHref(id, search),
                current: !onSignIns,
              },
              {
                label: "Sign-ins",
                href: signInsHref(id, search),
                current: onSignIns,
              },
            ]}
            renderLink={({ href, ...props }) => <Link href={href} {...props} />}
          />
          {children}
        </>
      )}
    </article>
  );
}
