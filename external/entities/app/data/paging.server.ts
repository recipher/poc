import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db";
import type { SelectQueryBuilder } from "kysely";

/** Where a page of a list falls among all that match. */
export interface Paged {
  /** How many match, on every page together. */
  total: number;
  /** The page shown: the last, for one past the end. */
  page: number;
  /** How many pages they fill: at least 1, even when there are none. */
  pages: number;
}

/**
 * Where page `page` (1 by default), `size` (`pageSize` by default) to a
 * page, of what `matching` matches falls, and the `limit` and `offset` its
 * rows are read with. Counted first, so a page past the end can show the
 * last instead.
 */
export async function pageOfMatches<DB, TB extends keyof DB, O>(
  matching: SelectQueryBuilder<DB, TB, O>,
  { page = 1, size = pageSize }: { page?: number; size?: number },
): Promise<{ paged: Paged; limit: number; offset: number }> {
  // Kysely can't infer the selection on a query of any tables: it's the one
  // column selected here.
  const { count } = (await matching
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow()) as { count: string };
  const total = Number(count);
  const pages = pagesOf(total, size);
  const shown = shownPage(page, pages);
  return {
    paged: { total, page: shown, pages },
    limit: size,
    offset: offsetOf(shown, size),
  };
}
