"use client";

import { UsersIcon } from "@heroicons/react/20/solid";
import { Moment } from "@poc/ui/components/moment";
import { TabBar } from "@poc/ui/components/tab-bar";
import { CouldntLoad, RecordNotFound } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ApiError } from "../../../lib/api";
import { userNoun } from "../../../lib/noun";
import { permissionsQuery, useUser } from "../../../lib/queries";
import { useListSearch, useUserId } from "../../../lib/search";
import {
  displayName,
  signInsHref,
  type UserDetails,
  userHref,
} from "../../../lib/users";
import { AdministratorBadge } from "../../../components/administrator-badge";
import { Block, ConnectionsLeft, Unblock } from "../../../components/block";
import { BlockedBadge } from "../../../components/blocked-badge";
import { FocusKept } from "../../../components/focus-kept";
import { GreyLines } from "../../../components/grey-lines";

export default function SelectedUserLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const id = useUserId();
  const { search } = useListSearch();
  const { data: user, error, isFetching, refetch } = useUser(id);
  const onSignIns = usePathname().endsWith("/sign-ins");
  const loading = !user && !error;

  return (
    <article>
      <title>{user ? displayName(user) : "Users"}</title>
      <WhileLoading
        loading={loading}
        label="User"
        placeholder={loading && <GreyLines />}
        className="flex flex-col gap-4"
      >
        {error instanceof ApiError && error.status === 404 ? (
          <RecordNotFound icon={UsersIcon} noun={userNoun} />
        ) : user ? (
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
              renderLink={({ href, ...props }) => (
                <Link href={href} {...props} />
              )}
            />
            {children}
          </>
        ) : (
          <FocusKept>
            <CouldntLoad
              noun={{ many: "this User" }}
              retrying={isFetching}
              onRetry={() => void refetch()}
            />
          </FocusKept>
        )}
      </WhileLoading>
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
        { label: "Name", value: user.name || "None yet" },
        {
          label: "Created",
          value: user.created ? <Moment at={user.created} /> : "Unknown",
        },
        {
          label: "Last sign-in",
          value: user.lastSignIn ? <Moment at={user.lastSignIn} /> : "None yet",
        },
        { label: "Sign-ins", value: String(user.signInCount) },
        {
          label: "User id",
          value: <span className="break-all">{user.id}</span>,
        },
      ]}
    />
  );
}
