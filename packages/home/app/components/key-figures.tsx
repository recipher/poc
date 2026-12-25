import type { AppSlug } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { cn } from "@poc/ui/lib/utils";

import { MaintenanceBadge } from "./maintenance-badge";

/** A figure, the App that owns what it counts, and where it lists them. */
export interface KeyFigure {
  label: string;
  value: number;
  /** The line under it, such as what it's out of. */
  detail: string;
  /** Whether its detail is something to look into. */
  warning?: boolean;
  app: AppSlug;
  to: string;
}

const count = new Intl.NumberFormat("en-GB");

/** The band of figures, four abreast when wide, each a link to its list. */
export function KeyFigures({
  figures,
  maintenance,
}: {
  figures: readonly KeyFigure[];
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
}) {
  return (
    <section
      aria-label="Key figures"
      className="grid grid-cols-2 gap-6 border-y border-border py-5 xl:grid-cols-4"
    >
      {figures.map(({ label, value, detail, warning, app, to }) => (
        <ShellLink
          key={label}
          app={app}
          to={to}
          className="-m-2 flex flex-col gap-1 rounded-md p-2 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground">
            {label} <MaintenanceBadge app={app} apps={maintenance} />
          </span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {count.format(value)}
          </span>
          <span
            className={cn(
              "text-xs",
              warning
                ? "font-medium text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {detail}
          </span>
        </ShellLink>
      ))}
    </section>
  );
}
