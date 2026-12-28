// What our staff's pages know of where they are and who's reading.
import { useLocation, useOutletContext } from "react-router";

import { carriedSearch } from "./everything";

/** What the Sections' layout gives every page in it. */
export interface PageContext {
  administrator: boolean;
}

/** Whether the User is an Administrator, whose names link to other Apps. */
export const useAdministrator = () =>
  useOutletContext<PageContext>().administrator;

/** Addresses a record's page from this one, keeping the table's filters. */
export function useRecordHref(): (path: string) => string {
  const carried = carriedSearch(useLocation());
  return (path) => `${path}${carried}`;
}
