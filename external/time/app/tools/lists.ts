import { listSize } from "@poc/tools";
import { z } from "zod";

/**
 * A list inside a result: its first `listSize` items, and how many it
 * holds in all.
 */
export const listOf = <Item extends z.ZodType>(item: Item) =>
  z.object({ total: z.number(), items: z.array(item) });

/** `all` as a {@link listOf}. */
export const listed = <Item>(all: readonly Item[]) => ({
  total: all.length,
  items: all.slice(0, listSize),
});
