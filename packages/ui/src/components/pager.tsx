import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import * as React from "react";

import { Button } from "./button";

/** Must pass through props `asChild` injects (label, classes). */
export interface PagerLinkProps {
  href: string;
  children: React.ReactNode;
}

/**
 * Previous and next links through a list's numbered pages, each at its own
 * address. `renderLink` draws the App's own link, and must pass on every prop it's
 * given. Leave it out for a single page. Two on one page need a `label` each.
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
