export const pageSize = 10;

export const maxPageSize = 100;

function wholeNumberOf(value: string | null | undefined) {
  return value != null && /^\d+$/.test(value) ? Number(value) : undefined;
}

export function pageOf(value: string | null | undefined): number {
  const page = wholeNumberOf(value);
  return page !== undefined && page >= 1 ? page : 1;
}

export function sizeOf(value: string | null | undefined): number {
  const size = wholeNumberOf(value);
  return size !== undefined && size >= 1
    ? Math.min(size, maxPageSize)
    : pageSize;
}

export function pagesOf(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

export function shownPage(page: number, pages: number): number {
  return Math.min(Math.max(page, 1), pages);
}

export function offsetOf(page: number, size: number): number {
  return (page - 1) * size;
}
