/** How many rows a page of a list holds, unless the address asks for more or fewer. */
export const pageSize = 10;

/** The most rows a page of a list may hold. */
export const maxPageSize = 100;

/**
 * The whole number in a query value, written in plain decimal digits, or
 * `undefined` for anything else, such as `0x2`, `1e1`, ` 3` or `1.5`.
 */
function wholeNumberOf(value: string | null | undefined) {
  return value != null && /^\d+$/.test(value) ? Number(value) : undefined;
}

/**
 * A one-based page number from a query value (`?page=`): 1 when it's
 * missing or isn't an integer of 1 or more, in plain decimal digits.
 */
export function pageOf(value: string | null | undefined): number {
  const page = wholeNumberOf(value);
  return page !== undefined && page >= 1 ? page : 1;
}

/**
 * How many rows a page holds, from a query value (`?size=`): `pageSize` when
 * it's missing or isn't an integer of 1 or more, in plain decimal digits, and
 * at most `maxPageSize`.
 */
export function sizeOf(value: string | null | undefined): number {
  const size = wholeNumberOf(value);
  return size !== undefined && size >= 1
    ? Math.min(size, maxPageSize)
    : pageSize;
}

/** How many pages `total` rows fill, `size` to a page: always at least 1. */
export function pagesOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/**
 * The page a list shows when asked for page `page` of `pages`: the first for
 * one before it, and the last for one past the end.
 */
export function shownPage(page: number, pages: number): number {
  return Math.min(Math.max(page, 1), pages);
}

/** How many rows come before page `page`, `size` to a page. */
export function offsetOf(page: number, size: number): number {
  return (page - 1) * size;
}
