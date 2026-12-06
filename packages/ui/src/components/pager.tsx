import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import * as React from "react";

import { Button } from "./button";

/**
 * What the Pager hands the router's link: where it goes and its icon. The
 * link must pass on the other props `asChild` gives it (its label and the
 * button's classes), as React Router's and Next.js's do.
 */
export interface PagerLinkProps {
  href: string;
  children: React.ReactNode;
}

/**
 * Previous, "Page N of M" and Next, in a `nav` labelled `label` ("Pages" by
 * default, so a page with two lists can tell their Pagers apart), for a list
 * shown a page at a time. Previous and Next are outline icon buttons
 * rendering `renderLink` through `asChild`, so each App passes its own
 * router's link (one that keeps the scroll, say), and `href` builds a page's
 * address. An end with nowhere to go is a disabled button. It always renders,
 * "Page 1 of 1" included.
 */
export function Pager({
  page,
  pages,
  href,
  renderLink,
  label = "Pages",
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  renderLink: (props: PagerLinkProps) => React.ReactElement;
  label?: string;
}) {
  const end = (to: number, label: string, icon: React.ReactNode) =>
    to < 1 || to > pages ? (
      <Button variant="outline" size="icon-sm" disabled aria-label={label}>
        {icon}
      </Button>
    ) : (
      <Button variant="outline" size="icon-sm" asChild aria-label={label}>
        {renderLink({ href: href(to), children: icon })}
      </Button>
    );

  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      {end(
        page - 1,
        "Previous page",
        <ChevronLeftIcon aria-hidden className="size-4" />,
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </span>
      {end(
        page + 1,
        "Next page",
        <ChevronRightIcon aria-hidden className="size-4" />,
      )}
    </nav>
  );
}
