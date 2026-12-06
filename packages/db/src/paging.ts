/** How many rows a page of a list holds, unless the address asks for more or fewer. */
export const pageSize = 10;

/** The most rows a page of a list may hold. */
export const maxPageSize = 100;

/**
 * A one-based page number from a query value (`?page=`): 1 when it's
 * missing or isn't an integer of 1 or more.
 */
export function pageOf(value: string | null | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * How many rows a page holds, from a query value (`?size=`): `pageSize` when
 * it's missing or isn't an integer of 1 or more, and at most `maxPageSize`.
 */
export function sizeOf(value: string | null | undefined): number {
  const size = Number(value);
  return Number.isInteger(size) && size >= 1
    ? Math.min(size, maxPageSize)
    : pageSize;
}

/** How many pages `total` rows fill, `size` to a page: always at least 1. */
export function pagesOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** How many rows come before page `page`, `size` to a page. */
export function offsetOf(page: number, size: number): number {
  return (page - 1) * size;
}
