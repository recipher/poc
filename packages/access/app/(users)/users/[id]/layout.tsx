"use client";

import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ApiError } from "../../../lib/api";
import { formatDateTime } from "../../../lib/format";
import { permissionsQuery, useUser } from "../../../lib/queries";
import { useListSearch, useUserId } from "../../../lib/search";
import {
  displayName,
  signInsHref,
  type UserDetails,
  userHref,
} from "../../../lib/users";
import { AdministratorBadge } from "../../../components/administrator-badge";
import { AllUsersLink } from "../../../components/all-users-link";
import { Block, ConnectionsLeft, Unblock } from "../../../components/block";
import { BlockedBadge } from "../../../components/blocked-badge";

export default function SelectedUserLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const id = useUserId();
  const { search } = useListSearch();
  const { data: user, error } = useUser(id);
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
          <UserHeader user={user} />
          <ConnectionsLeft user={user} />
          <TabBar
            label="User"
            tabs={[
              {
                label: "Permissions",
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

function UserHeader({ user }: { user: UserDetails }) {
  // Shared with the Permissions tab, which keeps it current as the switch
  // turns. Until FGA answers, or if it can't, there's no badge.
  const { data: permissions } = useQuery(permissionsQuery(user.id));
  return (
    <RecordHeader
      title={displayName(user)}
      badges={
        (user.blocked || permissions?.administrator) && (
          <>
            {user.blocked && <BlockedBadge />}
            {permissions?.administrator && <AdministratorBadge />}
          </>
        )
      }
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

function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}
