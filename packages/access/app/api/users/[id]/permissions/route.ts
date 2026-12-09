import { platform } from "@poc/fga";

import { fga, tuples } from "../../../../lib/fga.server";
import type { ManagementClient } from "../../../../lib/management-client.server";
import { readHeld, setAdministrator } from "../../../../lib/permissions.server";
import {
  type AdministratorRequest,
  type Permissions,
  selfAdministratorRefusal,
} from "../../../../lib/users";
import { forAdministrators, refuse } from "../../../administrators.server";

/**
 * The User with `id`'s email, which FGA knows them by (ADR 0033), looked up
 * in Auth0, so only an existing User has any: a 404 for none. Undefined for
 * a User without one.
 */
async function emailOf(management: ManagementClient, id: string) {
  return (await management.getUser(id)).email || undefined;
}

/** Whether the signed-in `email` may make and remove Administrators. */
function mayManage(email: string) {
  return fga
    .asker(email)
    .check(platform, "can_manage_administrators", { mutation: true });
}

const noEmail = "This User has no email, which FGA knows them by.";

/**
 * `GET /api/users/<id>/permissions`: whether the User is an Administrator,
 * what they Own, and whether the signed-in Administrator may change the
 * first. 404 for no such User; 503 when FGA is unavailable.
 */
export const GET = forAdministrators<{ id: string }>(
  async (_request, { user, management, params }) => {
    const email = await emailOf(management, params.id);
    if (!email) return refuse(409, noEmail);
    const [held, canManageAdministrators] = await Promise.all([
      readHeld(tuples(), email),
      mayManage(user.email),
    ]);
    return Response.json({
      ...held,
      canManageAdministrators,
    } satisfies Permissions);
  },
);

/**
 * `PATCH /api/users/<id>/permissions` with `{ administrator }`: makes the
 * User an Administrator, or removes them, idempotently, answering with
 * their Permissions. Only for a signed-in Administrator who
 * `can_manage_administrators` (403), never on themselves (409), so the last
 * Administrator can't remove themselves; only an existing User (404).
 */
export const PATCH = forAdministrators<{ id: string }>(
  async (request, { user, management, params }) => {
    const body = (await request.json().catch(() => undefined)) as
      Partial<AdministratorRequest> | undefined;
    if (typeof body?.administrator !== "boolean") {
      return refuse(
        400,
        "Say whether to make them an Administrator: { administrator }.",
      );
    }
    if (params.id === user.id) return refuse(409, selfAdministratorRefusal);
    if (!(await mayManage(user.email))) {
      return refuse(403, "only those who can manage Administrators can");
    }
    const email = await emailOf(management, params.id);
    if (!email) return refuse(409, noEmail);
    // Another User with your email is you, to FGA.
    if (email.toLowerCase() === user.email.toLowerCase()) {
      return refuse(409, selfAdministratorRefusal);
    }
    const client = tuples();
    await setAdministrator(client, email, body.administrator);
    return Response.json({
      ...(await readHeld(client, email)),
      canManageAdministrators: true,
    } satisfies Permissions);
  },
);
