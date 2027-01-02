import { useLocation } from "react-router";

/**
 * Whether another list than the one on show is loading, for a `ListAndDetail` or
 * `WhileLoading`. `search` is what `useAddressFilters` gives, and `listed` the part
 * of a search string that chooses the rows, as JSON can write it: a record opening,
 * or the page beside the list changing, then loads nothing here.
 */
export function useListLoading(
  search: string,
  listed: (search: string) => unknown,
) {
  const { search: shown } = useLocation();
  return JSON.stringify(listed(search)) !== JSON.stringify(listed(shown));
}
