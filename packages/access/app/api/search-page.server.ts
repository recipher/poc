import { searchLimit } from "../lib/management-client.server";
import { pageOf } from "../lib/users";

/**
 * The page (one-based) of a Management API search that the address's
 * `asked` names, `size` to a page, and how many pages there are, for Access's
 * API to answer with. `search` asks for a page, zero-based, as the
 * Management API counts them.
 *
 * The search pages only through its first {@link searchLimit} results, so
 * a page past them is read as the furthest it gives. A page past the end
 * gives the last page, at the cost of asking again, since only an answer
 * says how many pages there are.
 */
export async function searchPage<Found extends { total: number }>(
  asked: string | null,
  size: number,
  search: (page: number) => Promise<Found>,
) {
  const furthestPage = Math.floor(searchLimit / size);
  let page = Math.min(pageOf(asked), furthestPage);
  let found = await search(page - 1);
  const pages = Math.max(
    1,
    Math.min(Math.ceil(found.total / size), furthestPage),
  );
  if (page > pages) {
    page = pages;
    found = await search(page - 1);
  }
  return { found, page, pages };
}
