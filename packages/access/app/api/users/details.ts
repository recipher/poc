import type { ManagementUser } from "../../lib/management-client.server";
import type { UserDetails } from "../../lib/users";

/**
 * A Management API User as Access's API gives it to the browser. Auth0 gives
 * someone created without a name their email as one, so a name that's just
 * the email is no name.
 */
export function toUserDetails(user: ManagementUser): UserDetails {
  return {
    id: user.user_id,
    name: user.name && user.name !== user.email ? user.name : "",
    email: user.email ?? "",
    emailVerified: user.email_verified ?? false,
    blocked: user.blocked ?? false,
    created: user.created_at ?? null,
    lastSignIn: user.last_login ?? null,
    signInCount: user.logins_count ?? 0,
  };
}
