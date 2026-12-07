import {
  type ManagementLog,
  signInSucceeded,
} from "../../../../lib/management-client.server";
import type { SignIn } from "../../../../lib/sign-ins";

/**
 * A log entry of a Sign-in, from the Management API's log search, as
 * Access's API gives it to the browser: Auth0's description is the reason
 * only for one that failed.
 */
export function toSignIn(log: ManagementLog): SignIn {
  const succeeded = signInSucceeded(log.type);
  return {
    at: log.date,
    succeeded,
    reason: succeeded ? null : (log.description ?? null),
  };
}
