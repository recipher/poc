import { type SignInPage, signInPageSize } from "../../../../lib/sign-ins";
import { forAdministrators } from "../../../administrators.server";
import { toSignIn } from "./sign-in";

/**
 * `GET /api/users/<id>/sign-ins`: the User's first page of Sign-ins,
 * newest first, from Auth0's log search, or a 404 for an unknown User. The
 * log search has none for an unknown User rather than a 404, so it asks for
 * the User too, at once.
 */
export const GET = forAdministrators<{ id: string }>(
  async (_request, { management, params }) => {
    const [, found] = await Promise.all([
      management.getUser(params.id),
      management.searchSignIns({
        userId: params.id,
        page: 0,
        perPage: signInPageSize,
      }),
    ]);
    return Response.json({
      signIns: found.logs.map(toSignIn),
    } satisfies SignInPage);
  },
);
