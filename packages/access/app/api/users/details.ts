import type { ManagementUser } from "../../lib/management-client.server";
import type { UserDetails } from "../../lib/users";

/** A Management API User as Access's API gives it to the browser. */
export function toUserDetails(user: ManagementUser): UserDetails {
  return {
    id: user.user_id,
    name: user.name ?? "",
    email: user.email ?? "",
    emailVerified: user.email_verified ?? false,
    blocked: user.blocked ?? false,
    created: user.created_at ?? null,
    lastSignIn: user.last_login ?? null,
    signInCount: user.logins_count ?? 0,
  };
}
