import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import * as React from "react";

import { Button } from "./button";

/** Must pass through props `asChild` injects (label, classes). */
export interface PagerLinkProps {
  href: string;
  children: React.ReactNode;
}

/**
 * One step back or on: a link, or a disabled button at the end, where there's no
 * `href`. For a list's pages use `Pager`. `ListAndDetail` has its own of both.
 */
export function PagerStep({
  direction,
  label,
  href,
  variant = "outline",
  renderLink,
}: {
  direction: "previous" | "next";
  label: string;
  href: string | undefined;
  variant?: "outline" | "ghost";
  renderLink: (props: PagerLinkProps) => React.ReactElement;
}) {
  const Icon = direction === "previous" ? ChevronLeftIcon : ChevronRightIcon;
  const icon = <Icon aria-hidden className="size-4" />;
  return href === undefined ? (
    <Button variant={variant} size="icon-sm" disabled aria-label={label}>
      {icon}
    </Button>
  ) : (
    <Button variant={variant} size="icon-sm" asChild aria-label={label}>
      {renderLink({ href, children: icon })}
    </Button>
  );
}

/**
 * Previous and next links through a list's numbered pages, each at its own
 * address. `renderLink` draws the App's own link, and must pass on every prop it's
 * given. A list beside its record has its paging in `ListAndDetail`. Leave it out for a single page. Two on one page need a `label` each.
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
  const to = (page: number) =>
    page < 1 || page > pages ? undefined : href(page);

  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      <PagerStep
        direction="previous"
        label="Previous page"
        href={to(page - 1)}
        renderLink={renderLink}
      />
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </span>
      <PagerStep
        direction="next"
        label="Next page"
        href={to(page + 1)}
        renderLink={renderLink}
      />
    </nav>
  );
}
