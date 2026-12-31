import { Pager } from "@poc/ui/components/pager";
import { Link, useLocation } from "react-router";

import { type PageParameter, searchForPage } from "../lib/list-page";

export function ListPager({
  page,
  pages,
  parameter,
}: {
  page: number;
  pages: number;
  parameter?: PageParameter;
}) {
  const { pathname, search } = useLocation();
  return (
    <Pager
      page={page}
      pages={pages}
      href={(to) => pathname + searchForPage(search, to, parameter)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
