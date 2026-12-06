/** How many rows a page of a list holds. */
export const pageSize = 10;

/**
 * A one-based page number from a query value (`?page=`): 1 when it's
 * missing or isn't an integer of 1 or more.
 */
export function pageOf(value: string | null | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** How many pages `total` rows fill, `size` to a page: always at least 1. */
export function pagesOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** How many rows come before page `page`, `size` to a page. */
export function offsetOf(page: number, size: number): number {
  return (page - 1) * size;
}
