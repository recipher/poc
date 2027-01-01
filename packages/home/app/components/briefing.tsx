import { ArrowRightIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { cn } from "@poc/ui/lib/utils";
import { createContext, use } from "react";

export function Briefing({ children }: { children: React.ReactNode }) {
  return <div className="flex w-full max-w-6xl flex-col gap-8">{children}</div>;
}

/** Keeps the rail as the same elements whether `children` is null or not so focus survives layout changes. */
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

const PanelLevel = createContext<2 | 3>(2);

export function UnderHeading({ children }: { children: React.ReactNode }) {
  return <PanelLevel value={3}>{children}</PanelLevel>;
}

export function PanelHeading({
  sub = false,
  children,
}: {
  sub?: boolean;
  children: React.ReactNode;
}) {
  const level = use(PanelLevel);
  const Heading = `h${sub ? ((level + 1) as 3 | 4) : level}` as const;
  return (
    <Heading
      className={
        sub
          ? "text-sm font-medium text-muted-foreground"
          : "text-sm font-semibold"
      }
    >
      {children}
    </Heading>
  );
}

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
          <PanelHeading>{title}</PanelHeading>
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
