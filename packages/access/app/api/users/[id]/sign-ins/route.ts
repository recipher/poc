import { type SignInPage, signInPageSize } from "../../../../lib/sign-ins";
import { forAdministrators } from "../../../administrators.server";
import { searchPage } from "../../../search-page.server";
import { toSignIn } from "./sign-in";

/**
 * `GET /api/users/<id>/sign-ins?page=<n>`: a page (one-based) of the User's
 * Sign-ins, newest first, from Auth0's log search, or a 404 for an unknown
 * User. The log search has none for an unknown User rather than a 404, so
 * it asks for the User first, and searches by their id and email (an
 * attempt by a Blocked User is logged with only the username typed). A
 * page past the end gives the last
 * page, as the User list does (see `searchPage`).
 */
export const GET = forAdministrators<{ id: string }>(
  async (request, { management, params }) => {
    const { email } = await management.getUser(params.id);
    const { found, page, pages } = await searchPage(
      new URL(request.url).searchParams.get("page"),
      signInPageSize,
      (page) =>
        management.searchSignIns({
          userId: params.id,
          email,
          page,
          perPage: signInPageSize,
        }),
    );
    return Response.json({
      signIns: found.logs.map(toSignIn),
      page,
      pages,
    } satisfies SignInPage);
  },
);
