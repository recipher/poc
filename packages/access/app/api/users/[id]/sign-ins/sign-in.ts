import {
  type ManagementLog,
  signInSucceeded,
} from "../../../../lib/management-client.server";
import type { SignIn } from "../../../../lib/sign-ins";

/** Auth0's `description` is only a failure reason on failed Sign-ins. */
export function toSignIn(log: ManagementLog): SignIn {
  const succeeded = signInSucceeded(log.type);
  return {
    id: log.log_id,
    at: log.date,
    succeeded,
    reason: succeeded ? null : (log.description ?? null),
    app: appOf(log.client_name ?? ""),
    ip: log.ip ?? null,
    place: placeOf(log.location_info),
    browser: log.user_agent ?? null,
  };
}

/**
 * The App a client is for: `poc-<stage>-<name>`, as infra names each App's
 * client, becomes the capitalised name (`poc-dev-worker` is "Worker").
 * Any other client keeps Auth0's name for it.
 */
function appOf(clientName: string): string {
  const name = /^poc-.+-([a-z]+)$/.exec(clientName)?.[1];
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : clientName;
}

function placeOf(location: ManagementLog["location_info"]): string | null {
  const parts = [location?.city_name, location?.country_name].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}
