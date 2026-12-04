"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";

import { ApiError } from "../../lib/api";
import { formatDateTime, yesNo } from "../../lib/format";
import { userQuery } from "../../lib/queries";
import type { UserDetails } from "../../lib/users";
import { Block } from "../../components/block";

/**
 * One User: `/users/<user_id>`, its own address, so it can be shared. Shows
 * everything Access knows of them.
 */
export default function UserPage() {
  // Next's `useParams` gives the segment as the address has it, encoded
  // (`auth0%7C…`), though route handlers get it decoded.
  const id = decodeURIComponent(useParams<{ id: string }>().id);
  const { data, error } = useQuery(userQuery(id));

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <title>User</title>
      <Link
        href="/users"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        ← Users
      </Link>
      {error ? (
        error instanceof ApiError && error.status === 404 ? (
          <>
            <h1 className="text-2xl font-semibold">No such User</h1>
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
        <p role="status" className="text-muted-foreground">
          Loading the User…
        </p>
      ) : (
        <Details user={data} />
      )}
    </main>
  );
}

function Details({ user }: { user: UserDetails }) {
  const fields: [string, string][] = [
    ["Name", user.name],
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
      <h1 className="text-2xl font-semibold">{user.name || user.id}</h1>
      <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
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
