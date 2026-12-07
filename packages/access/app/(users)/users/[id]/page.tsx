"use client";

import { useParams } from "next/navigation";

import { formatDateTime, yesNo } from "../../../lib/format";
import { useShownUser } from "../../../lib/queries";
import { userIdOf } from "../../../lib/search";

/**
 * A User's Details, at `/users/<user_id>`: everything Access knows of them,
 * under the header their page's layout gives them. It reads the User through
 * the layout's own query, and the layout shows it only once it has them.
 */
export default function UserDetailsPage() {
  const id = userIdOf(useParams<{ id: string }>().id);
  const { data: user } = useShownUser(id);
  if (!user) return null;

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
    <dl className="grid max-w-xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      {fields.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** In place of a field the User has no value for, such as a name. */
function NotSet() {
  return <span className="text-muted-foreground">Not set</span>;
}
