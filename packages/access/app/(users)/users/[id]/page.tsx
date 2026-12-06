"use client";

import { Badge } from "@poc/ui/components/badge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";

import { ApiError } from "../../../lib/api";
import { formatDateTime, yesNo } from "../../../lib/format";
import { listedUser, userQuery, useSetBlocked } from "../../../lib/queries";
import { useListSearch, userIdOf } from "../../../lib/search";
import { displayName, type UserDetails } from "../../../lib/users";
import { AllUsersLink } from "../../../components/all-users-link";
import { Block, Unblock } from "../../../components/block";

/**
 * One User, beside the list: `/users/<user_id>`, its own address, so it can
 * be shared. Shows everything Access knows of them, starting from what the
 * list already has while it fetches them afresh.
 */
export default function SelectedUser() {
  const id = userIdOf(useParams<{ id: string }>().id);
  const { search } = useListSearch();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({
    ...userQuery(id),
    placeholderData: () => listedUser(queryClient, id),
  });

  return (
    <article className="flex flex-col gap-4">
      <title>{data ? displayName(data) : "Users"}</title>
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
      ) : !data ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the User…
        </p>
      ) : (
        <Details user={data} />
      )}
    </article>
  );
}

function Details({ user }: { user: UserDetails }) {
  const unblocking = useSetBlocked(user);
  const fields: [string, React.ReactNode][] = [
    ["Name", user.name || <NotSet />],
    ["Email", user.email],
    ["Email verified", yesNo(user.emailVerified)],
    ["Blocked", yesNo(user.blocked)],
    ["Created", formatDateTime(user.created, "Unknown")],
    ["Last sign-in", formatDateTime(user.lastSignIn)],
    ["Sign-ins", String(user.signInCount)],
    ["User id", user.id],
  ];
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{displayName(user)}</h2>
          {user.blocked && <Badge variant="destructive">Blocked</Badge>}
        </div>
        {user.blocked ? (
          <Unblock unblocking={unblocking} />
        ) : (
          <Block user={user} />
        )}
      </header>
      {unblocking.error && (
        <p role="alert" className="text-destructive">
          Couldn’t unblock this User: {unblocking.error.message}
        </p>
      )}
      <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        {fields.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="break-all">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** In place of a field the User has no value for, such as a name. */
function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}
