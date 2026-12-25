// The frame every Home is laid out in: hairlines and type, no cards.
import { ArrowRightIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { cn } from "@poc/ui/lib/utils";
import { createContext, use } from "react";

/** Home's column, centred: its bands one above another. */
export function Briefing({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      {children}
    </div>
  );
}

/**
 * What to act on, wide on the left, beside `rail`, what to know, behind a
 * hairline. Below `xl` the rail goes underneath. With nothing to act on,
 * `children` being `null`, what to know goes side by side instead. The rail
 * is the same elements either way, so one keeps its focus as that changes.
 */
export function BriefingColumns({
  children,
  rail,
}: {
  children: React.ReactNode;
  rail: React.ReactNode;
}) {
  const alone = children === null;
  return (
    <div
      className={cn(
        "grid gap-10",
        alone
          ? "xl:grid-cols-2"
          : "xl:grid-cols-[minmax(0,1.65fr)_minmax(19rem,1fr)]",
      )}
    >
      {!alone && <div className="flex min-w-0 flex-col gap-10">{children}</div>}
      <div
        className={
          alone
            ? "contents"
            : "flex min-w-0 flex-col gap-10 xl:border-l xl:border-border xl:pl-8"
        }
      >
        {rail}
      </div>
    </div>
  );
}

/** The level of the headings of the panels here. */
const PanelLevel = createContext<2 | 3>(2);

/** `children`, whose panels are under a heading of their own. */
export function UnderHeading({ children }: { children: React.ReactNode }) {
  return <PanelLevel value={3}>{children}</PanelLevel>;
}

/** A panel's heading, or with `sub`, one of a list within it. */
export function PanelHeading({
  sub = false,
  className,
  children,
}: {
  sub?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const level = use(PanelLevel);
  const Heading = `h${sub ? ((level + 1) as 3 | 4) : level}` as const;
  return <Heading className={className}>{children}</Heading>;
}

/**
 * A panel: its title, with what `detail` it covers and any `badge`, beside
 * a link to where the App that owns it shows the rest.
 */
export function BriefingPanel({
  title,
  detail,
  badge,
  link,
  children,
}: {
  title: string;
  detail?: string;
  badge?: React.ReactNode;
  link: { app: string; to: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <PanelHeading className="text-sm font-semibold">{title}</PanelHeading>
          {detail && (
            <span className="text-xs text-muted-foreground">{detail}</span>
          )}
          {badge}
        </div>
        <ShellLink
          app={link.app}
          to={link.to}
          className="inline-flex shrink-0 items-center gap-1 rounded-md text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {link.label}
          <ArrowRightIcon aria-hidden className="size-4" />
        </ShellLink>
      </div>
      {children}
    </section>
  );
}
