import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";
import * as React from "react";

import { Button } from "./button";

/** Must pass through props `asChild` injects (label, classes). */
export interface PagerLinkProps {
  href: string;
  children: React.ReactNode;
}

/** Where a page of rows stands in its list. */
export interface Paging {
  /** The page the rows are. */
  page: number;
  /** The page on its way, which the buttons step from. */
  asked?: number;
  pages: number;
  /** How many a full page holds. */
  size: number;
  /** How many the list holds, on every page together. */
  total: number;
  href: (page: number) => string;
}

/** "11 to 20 of 48". */
export const rangeOf = ({
  page,
  size,
  total,
}: Pick<Paging, "page" | "size" | "total">) =>
  `${(page - 1) * size + 1} to ${Math.min(page * size, total)} of ${total}`;

/**
 * One step back or on: a link, or a disabled button at the end, where there's no
 * `href`. For a list's pages use `Pager`, which has both.
 */
export function PagerStep({
  direction,
  label,
  href,
  renderLink,
}: {
  direction: "previous" | "next";
  label: string;
  href: string | undefined;
  renderLink: (props: PagerLinkProps) => React.ReactElement;
}) {
  const Icon = direction === "previous" ? ChevronLeftIcon : ChevronRightIcon;
  const icon = <Icon aria-hidden className="size-4" />;
  return href === undefined ? (
    <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
      {icon}
    </Button>
  ) : (
    <Button variant="ghost" size="icon-sm" asChild aria-label={label}>
      {renderLink({ href, children: icon })}
    </Button>
  );
}

/**
 * Which rows of how many, and the steps to the pages either side, each at its own
 * address. Put it after the rows. It stays for a single page, which still says how
 * many there are, and draws nothing for an empty list, whose message says so.
 *
 * `renderLink` draws the App's own link, and must pass on every prop it's given.
 * Two on one page need a `label` each. `ListAndDetail`, `Notes` and `ChangesTab`
 * have their own: give them the paging. `dimmed` is for rows that are old, while
 * others load.
 */
export function Pager({
  page,
  asked = page,
  pages,
  size,
  total,
  href,
  renderLink,
  label = "Pages",
  dimmed = false,
  className,
}: Paging & {
  renderLink: (props: PagerLinkProps) => React.ReactElement;
  label?: string;
  dimmed?: boolean;
  className?: string;
}) {
  if (total === 0) return null;
  return (
    <nav
      aria-label={label}
      className={cn("flex items-center justify-between gap-3", className)}
    >
      <span
        data-dimmed={dimmed || undefined}
        className="text-sm text-muted-foreground tabular-nums transition-opacity duration-150 data-dimmed:opacity-45"
      >
        {rangeOf({ page, size, total })}
      </span>
      <span className="flex gap-1">
        <PagerStep
          direction="previous"
          label="Previous page"
          href={asked > 1 ? href(asked - 1) : undefined}
          renderLink={renderLink}
        />
        <PagerStep
          direction="next"
          label="Next page"
          href={asked < pages ? href(asked + 1) : undefined}
          renderLink={renderLink}
        />
      </span>
    </nav>
  );
}
