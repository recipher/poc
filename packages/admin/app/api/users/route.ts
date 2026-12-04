import { searchLimit, usersPerPage } from "../../lib/management.server";
import { pageOf, type UserPage } from "../../lib/users";
import { forAdministrators } from "../administrators.server";
import { details } from "./details";

/** The furthest page of a search the Management API will give. */
const lastPage = Math.ceil(searchLimit / usersPerPage);

/**
 * `GET /api/users?q=<search>&page=<n>`: a page (one-based) of Users whose
 * name or email matches the search, 50 to a page.
 */
export const GET = forAdministrators(async (request, { management }) => {
  const query = new URL(request.url).searchParams;
  const page = Math.min(pageOf(query.get("page")), lastPage);
  const found = await management.searchUsers({
    search: query.get("q") ?? "",
    page: page - 1,
  });
  const pages = Math.max(
    1,
    Math.ceil(Math.min(found.total, searchLimit) / usersPerPage),
  );
  return Response.json({
    users: found.users.map(details),
    page,
    pages,
  } satisfies UserPage);
});
