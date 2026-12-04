"use client";

import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";

import { ApiError } from "../../../lib/api";
import { formatDateTime, yesNo } from "../../../lib/format";
import { listedUser, userQuery } from "../../../lib/queries";
import { useListSearch, userIdOf } from "../../../lib/search";
import { displayName, type UserDetails } from "../../../lib/users";
import { Block } from "../../../components/block";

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
      {/* Narrow, the list is hidden while a User is selected. */}
      <Link
        href={`/${search}`}
        aria-label="All Users"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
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
      <h2 className="text-xl font-semibold">{displayName(user)}</h2>
      <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        {fields.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd className="break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <Block user={user} />
    </>
  );
}

/** In place of a field the User has no value for, such as a name. */
function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}
