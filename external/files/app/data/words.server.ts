import { type RawBuilder, sql } from "kysely";

/** Whether `text` holds each of `words`, in any case: all of them, for a query. */
export const eachWordIn = (
  text: RawBuilder<string>,
  words: string,
): RawBuilder<boolean>[] =>
  words
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (word) =>
        sql<boolean>`position(lower(${word}::text) in lower(${text})) > 0`,
    );
