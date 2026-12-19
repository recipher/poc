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

/** The page a paged Tool is asked for, of `what`. */
export const pageAsked = (what: string) =>
  z.number().int().min(1).optional().describe(`The page of ${what}, from 1.`);

/**
 * The most a Worker's or a Type's name takes in a result, in bytes as JSON.
 * A Worker's name has no limit of its own and a Type's may be 80 characters
 * of several bytes each, so 25 rows that each carry both could pass the
 * Shell's limit on a result (`resultLimitBytes`), which the model can't
 * narrow its way out of.
 */
export const nameBytes = 160;

const encoder = new TextEncoder();
/** What `text` takes inside a JSON string, in bytes. */
const jsonBytes = (text: string) =>
  encoder.encode(JSON.stringify(text)).length - 2;

/**
 * `name` as a result carries it: whole where it fits in `nameBytes`, and
 * otherwise as many of its first characters as fit, then "…". The whole
 * name is on the page the row's link opens.
 */
export function shortName(name: string): string {
  if (jsonBytes(name) <= nameBytes) return name;
  const room = nameBytes - jsonBytes("…");
  let kept = "";
  let used = 0;
  for (const character of name) {
    used += jsonBytes(character);
    if (used > room) break;
    kept += character;
  }
  return `${kept}…`;
}
