import { useLocation, useOutletContext } from "react-router";

import { carriedSearch } from "./everything";

export interface PageContext {
  administrator: boolean;
}

export const useAdministrator = () =>
  useOutletContext<PageContext>().administrator;

export function useRecordHref(): (path: string) => string {
  const carried = carriedSearch(useLocation());
  return (path) => `${path}${carried}`;
}
