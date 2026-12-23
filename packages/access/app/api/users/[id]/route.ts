import { endBlockedUsersConnections } from "../../../lib/connections.server";
import {
  type BlockAnswer,
  type BlockRequest,
  selfBlockRefusal,
  type UserDetails,
} from "../../../lib/users";
import { forAdministrators, refuse } from "../../administrators.server";
import { toUserDetails } from "../details";

/** `GET /api/users/<id>`: one User, or a 404. */
export const GET = forAdministrators<{ id: string }>(
  async (_request, { management, params }) =>
    Response.json(
      toUserDetails(await management.getUser(params.id)) satisfies UserDetails,
    ),
);

/**
 * `PATCH /api/users/<id>` with `{ blocked }`: blocks or unblocks the User,
 * answering with them, or a 404. An Administrator can't block themselves
 * (409), so they can't lock the last Administrator out.
 *
 * Blocking then ends the User's Connections (ADR 0102). If it can't, the
 * block stands and the answer says `connectionsLeft`: `DELETE
 * /api/users/<id>/connections` tries again.
 */
export const PATCH = forAdministrators<{ id: string }>(
  async (request, { user, management, params }) => {
    const body = (await request.json().catch(() => undefined)) as
      Partial<BlockRequest> | undefined;
    if (typeof body?.blocked !== "boolean") {
      return refuse(400, "Say whether to block the User: { blocked }.");
    }
    if (body.blocked && params.id === user.id) {
      return refuse(409, selfBlockRefusal);
    }
    const updated = await management.setBlocked(params.id, body.blocked);
    // After the block, so no new one can be made meanwhile.
    const ended =
      !body.blocked ||
      (await endBlockedUsersConnections(management, params.id));
    return Response.json({
      ...toUserDetails(updated),
      ...(!ended && { connectionsLeft: true }),
    } satisfies BlockAnswer);
  },
);
