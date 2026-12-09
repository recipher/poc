"use client";

import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import Link from "next/link";

import { ApiError } from "../../../lib/api";
import { formatDateTime } from "../../../lib/format";
import { useUser } from "../../../lib/queries";
import { useListSearch, useUserId } from "../../../lib/search";
import { displayName, type UserDetails, userHref } from "../../../lib/users";
import { AllUsersLink } from "../../../components/all-users-link";
import { Block, Unblock } from "../../../components/block";
import { BlockedBadge } from "../../../components/blocked-badge";

/**
 * One User, beside the list: `/users/<user_id>`, its own address, so it can
 * be shared. Fetches them, starting from what the list already has, and
 * heads their page with their name, a Blocked badge, Block or Unblock and
 * their details, as a Worker's and an Account's pages are headed, then the
 * tabs, each keeping the list's search, above the tab inside it. Its one
 * tab, Sign-ins, is the page at `/users/<id>`, and at its old address,
 * `/users/<id>/sign-ins`. Says so if there's no such User or they couldn't
 * be loaded, in place of that page.
 */
export default function SelectedUserLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const id = useUserId();
  const { search } = useListSearch();
  const { data: user, error } = useUser(id);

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
          <UserHeader user={user} />
          <TabBar
            label="User"
            tabs={[
              {
                label: "Sign-ins",
                href: userHref(id, search),
                current: true,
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

/**
 * The User's header: their name, Blocked badge and Block or Unblock, their
 * email and whether it's verified, and everything else Access knows of
 * them.
 */
function UserHeader({ user }: { user: UserDetails }) {
  return (
    <RecordHeader
      title={displayName(user)}
      badges={user.blocked && <BlockedBadge />}
      actions={user.blocked ? <Unblock user={user} /> : <Block user={user} />}
      summary={
        <>
          <span className="break-all">{user.email}</span>
          <span>
            {user.emailVerified ? "Email verified" : "Email not verified"}
          </span>
        </>
      }
      details={[
        { label: "Name", value: user.name || <NotSet /> },
        { label: "Created", value: formatDateTime(user.created, "Unknown") },
        { label: "Last sign-in", value: formatDateTime(user.lastSignIn) },
        { label: "Sign-ins", value: String(user.signInCount) },
        {
          label: "User id",
          value: <span className="break-all">{user.id}</span>,
        },
      ]}
    />
  );
}

/** In place of a field the User has no value for, such as a name. */
function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}
