import { tuples } from "../../../lib/fga.server";
import { mayManageAdministrators } from "../../../lib/gate.server";
import { setAdministrator } from "../../../lib/permissions.server";
import { selfAdministratorRefusal } from "../../../lib/users";
import { forAdministrators, refuse } from "../../administrators.server";

/**
 * `DELETE /api/administrators/<email>`: removes the email as an
 * Administrator, deleting its `platform:poc#administrator` tuple, a missing
 * one ignored, so it's idempotent: 204. For the Administrators view's emails
 * with no User yet, which have no User's Permissions to change; a User's go
 * through `PATCH /api/users/<id>/permissions`. Guarded as that is: never
 * your own email, in any case (409), and only for a signed-in Administrator
 * who `can_manage_administrators` (403). 503 when FGA is unavailable.
 */
export const DELETE = forAdministrators<{ email: string }>(
  async (_request, { user, params }) => {
    const email = params.email.trim();
    if (email.toLowerCase() === user.email.toLowerCase()) {
      return refuse(409, selfAdministratorRefusal);
    }
    if (!(await mayManageAdministrators(user.email))) {
      return refuse(403, "only those who can manage Administrators can");
    }
    await setAdministrator(tuples().writer, email, false);
    return new Response(null, { status: 204 });
  },
);
