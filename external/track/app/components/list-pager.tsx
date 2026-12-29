import { Pager } from "@poc/ui/components/pager";
import { Link, useLocation } from "react-router";

import { searchForPage } from "../lib/list-page";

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
