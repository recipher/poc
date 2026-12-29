import type { Kysely, KyselyPlugin } from "kysely";

import type { DB } from "../../db/types.ts";

export async function countQueries<Read>(
  db: Kysely<DB>,
  read: (db: Kysely<DB>) => Promise<Read>,
): Promise<{ value: Read; queries: number }> {
  let queries = 0;
  const counter: KyselyPlugin = {
    transformQuery: ({ node }) => node,
    // Once for each query run, where a subquery is transformed as one too.
    transformResult: ({ result }) => {
      queries += 1;
      return Promise.resolve(result);
    },
  };
  const value = await read(db.withPlugin(counter));
  return { value, queries };
}
