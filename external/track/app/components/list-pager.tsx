import { Pager } from "@poc/ui/components/pager";
import { Link, useLocation } from "react-router";

import { searchForPage } from "../lib/list-page";

/**
 * The Pager under a list shown a page at a time: Previous and Next keep
 * the path and the rest of the search, so the selection beside the list
 * stays open, and the scroll stays put.
 */
export function ListPager({ page, pages }: { page: number; pages: number }) {
  const { pathname, search } = useLocation();
  return (
    <Pager
      page={page}
      pages={pages}
      href={(to) => pathname + searchForPage(search, to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
