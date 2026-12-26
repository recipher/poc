// What the two sections of a non-Administrator's Home are made of.
import { ArrowRightIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { cn } from "@poc/ui/lib/utils";

import { UnderHeading } from "./briefing";

/**
 * A section of Home, named `title`, which shows as its heading only when
 * `headed`, as when there's another beside it. `bar` goes beside the heading,
 * above a hairline, and `children`, its panels, below.
 */
export function HomeSection({
  title,
  headed,
  bar,
  children,
}: {
  title: string;
  headed: boolean;
  bar?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-6">
      {(headed || bar) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border pb-3">
          {headed && (
            <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {title}
            </h2>
          )}
          {bar}
        </div>
      )}
      {headed ? <UnderHeading>{children}</UnderHeading> : children}
    </section>
  );
}

/** A quiet link to a record or a page of `app`'s. */
export function QuickLink({
  app,
  to,
  className,
  children,
}: {
  app: string;
  to: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <ShellLink
      app={app}
      to={to}
      className={cn(
        "inline-flex items-center gap-1 rounded-md text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      {children}
      <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
    </ShellLink>
  );
}
