import { tuples } from "../../../../lib/fga.server";
import { mayManageAdministrators as mayManage } from "../../../../lib/gate.server";
import type { ManagementClient } from "../../../../lib/management-client.server";
import { readHeld, setAdministrator } from "../../../../lib/permissions.server";
import {
  type AdministratorRequest,
  type Permissions,
  selfAdministratorRefusal,
} from "../../../../lib/users";
import { forAdministrators, refuse } from "../../../administrators.server";

/** Looks up the User's email in Auth0 because FGA keys on email (ADR 0033) and unknown Users must 404. */
async function emailOf(management: ManagementClient, id: string) {
  return (await management.getUser(id)).email || undefined;
}

const noEmail = "This User has no email, which FGA knows them by.";

export const GET = forAdministrators<{ id: string }>(
  async (_request, { user, management, params }) => {
    const email = await emailOf(management, params.id);
    if (!email) return refuse(409, noEmail);
    const [held, canManageAdministrators] = await Promise.all([
      readHeld(tuples().reader, email),
      mayManage(user.email),
    ]);
    return Response.json({
      ...held,
      canManageAdministrators,
    } satisfies Permissions);
  },
);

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
    const { reader, writer } = tuples();
    await setAdministrator(writer, email, body.administrator);
    return Response.json({
      ...(await readHeld(reader, email)),
      canManageAdministrators: true,
    } satisfies Permissions);
  },
);
