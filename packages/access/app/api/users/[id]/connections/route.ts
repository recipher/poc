import { endBlockedUsersConnections } from "../../../../lib/connections.server";
import { forAdministrators, refuse } from "../../../administrators.server";

/**
 * `DELETE /api/users/<id>/connections`: tries again to end the Connections
 * a block couldn't (ADR 0102), answering 204, with none left too, or a 502
 * if Auth0 fails again. Only for a Blocked User (409): anyone else's are
 * theirs alone to end, in Settings.
 */
export const DELETE = forAdministrators<{ id: string }>(
  async (_request, { management, params }) => {
    const { blocked } = await management.getUser(params.id);
    if (!blocked) return refuse(409, "They're no longer blocked.");
    return (await endBlockedUsersConnections(management, params.id))
      ? new Response(null, { status: 204 })
      : refuse(502, "Auth0 didn't end them");
  },
);
