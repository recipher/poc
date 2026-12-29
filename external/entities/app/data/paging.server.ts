import { offsetOf, pagesOf, pageSize, shownPage } from "@poc/db";
import type { SelectQueryBuilder } from "kysely";

export interface Paged {
  total: number;
  page: number;
  pages: number;
}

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
