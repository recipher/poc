import { tuples } from "../../../lib/fga.server";
import { mayManageAdministrators } from "../../../lib/gate.server";
import { setAdministrator } from "../../../lib/permissions.server";
import { selfAdministratorRefusal } from "../../../lib/users";
import { forAdministrators, refuse } from "../../administrators.server";

/** Removes an Administrator email with no Auth0 User yet (existing Users go through `PATCH /api/users/<id>/permissions`). */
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
