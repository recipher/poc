import { type SignInPage, signInPageSize } from "../../../../lib/sign-ins";
import { forAdministrators } from "../../../administrators.server";
import { searchPage } from "../../../search-page.server";
import { toSignIn } from "./sign-in";

/**
 * Fetches the User first because Auth0's log search returns empty rather than
 * 404 for unknown Users, and searches by both id and email because blocked-User
 * attempts log only the typed username.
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
      total: found.total,
    } satisfies SignInPage);
  },
);
