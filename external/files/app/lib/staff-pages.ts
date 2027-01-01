import { useLocation, useOutletContext } from "react-router";

import { carriedSearch, listBehind } from "./everything";
import { yourFilesPath } from "./your-files";

export interface PageContext {
  /** Whether they have our staff's pages, beside a Counterparty's. */
  staff: boolean;
  administrator: boolean;
}

export const useAdministrator = () =>
  useOutletContext<PageContext>().administrator;

/** The list behind a page: the one a record was opened from, as it was. */
export function useListBehind(): { place: string; to: string } {
  const { staff } = useOutletContext<PageContext>();
  const { search } = useLocation();
  return staff
    ? listBehind(search)
    : { place: "Your files", to: yourFilesPath };
}

export function useRecordHref(): (path: string) => string {
  const carried = carriedSearch(useLocation());
  return (path) => `${path}${carried}`;
}
