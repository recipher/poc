import { signInSearchLimit } from "../../../../lib/management-client.server";
import { type SignInPage, signInPageSize } from "../../../../lib/sign-ins";
import { pageOf } from "../../../../lib/users";
import { forAdministrators } from "../../../administrators.server";
import { toSignIn } from "./sign-in";

/**
 * The furthest page the log search will give: it pages only through its
 * first {@link signInSearchLimit} results.
 */
const furthestPage = Math.floor(signInSearchLimit / signInPageSize);

/**
 * `GET /api/users/<id>/sign-ins?page=<n>`: a page (one-based) of the User's
 * Sign-ins, newest first, from Auth0's log search, or a 404 for an unknown
 * User. The log search has none for an unknown User rather than a 404, so
 * it asks for the User too, at once. A page past the end gives the last
 * page, at the cost of asking again, since only the answer says how many
 * pages there are, as the User list does.
 */
export const GET = forAdministrators<{ id: string }>(
  async (request, { management, params }) => {
    const pageAt = (page: number) =>
      management.searchSignIns({
        userId: params.id,
        page: page - 1,
        perPage: signInPageSize,
      });

    let page = Math.min(
      pageOf(new URL(request.url).searchParams.get("page")),
      furthestPage,
    );
    let [, found] = await Promise.all([
      management.getUser(params.id),
      pageAt(page),
    ]);
    const pages = Math.max(
      1,
      Math.min(Math.ceil(found.total / signInPageSize), furthestPage),
    );
    if (page > pages) {
      page = pages;
      found = await pageAt(page);
    }
    return Response.json({
      signIns: found.logs.map(toSignIn),
      page,
      pages,
    } satisfies SignInPage);
  },
);
