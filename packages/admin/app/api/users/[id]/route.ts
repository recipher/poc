import type { UserDetails } from "../../../lib/users";
import { forAdministrators } from "../../administrators.server";
import { details } from "../details";

/** `GET /api/users/<id>`: one User, or a 404. */
export const GET = forAdministrators<{ id: string }>(
  async (_request, { management, params }) =>
    Response.json(
      details(await management.getUser(params.id)) satisfies UserDetails,
    ),
);
