import { Pager } from "@poc/ui/components/pager";
import { Link, useLocation } from "react-router";

import { type PageParameter, searchForPage } from "../lib/list-page";

export function ListPager({
  page,
  pages,
  size,
  total,
  parameter,
}: {
  page: number;
  pages: number;
  size: number;
  total: number;
  parameter?: PageParameter;
}) {
  const { pathname, search } = useLocation();
  return (
    <Pager
      page={page}
      pages={pages}
      size={size}
      total={total}
      href={(to) => pathname + searchForPage(search, to, parameter)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
