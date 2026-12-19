import * as React from "react";

import type { TabLinkProps } from "@poc/ui/components/tab-bar";
import { cn } from "@poc/ui/lib/utils";

import {
  statusHeadingEnd,
  statusHeadingInset,
  statusHeadingType,
} from "../status-page";

/** One of an App's Sections: its label, its address, and whether it's current. */
export interface AppSection {
  label: string;
  href: string;
  current: boolean;
}

/**
 * An App's App header, inside the frame below the Shell header: the App's
 * `label` as the page's only `h1`, then its Sections, in a `nav` labelled
 * "Sections" shown only for more than one, and on the right at most one
 * `action` (a primary button). A full-width 1px line closes it, which the
 * current Section's underline sits on. It doesn't stick.
 *
 * From `md`, the heading takes a list column's width (`md:w-80`), so the
 * Sections start directly above an App's second column.
 *
 * The heading takes the status page heading's type and inset
 * (`status-page.ts`), so it sits where the App's loading and error pages put
 * theirs. `renderLink` draws each Section with the App's router's link, as
 * `TabBar`'s does. Below `md`, the heading and action share a row and the
 * Sections take a second, which scrolls sideways.
 */
export function AppHeader({
  label,
  sections,
  renderLink,
  action,
}: {
  label: string;
  action?: React.ReactNode;
} & (
  | { sections?: undefined; renderLink?: undefined }
  | {
      sections: AppSection[];
      renderLink: (props: TabLinkProps) => React.ReactElement;
    }
)) {
  const nav = sections && sections.length > 1;
  return (
    <header
      className="flex flex-wrap items-center gap-x-6 border-b md:flex-nowrap"
      style={{ paddingInline: statusHeadingInset }}
    >
      <div
        className={cn("min-w-0 flex-1 md:flex-none", nav && "md:w-80")}
        style={{
          paddingTop: statusHeadingInset,
          paddingBottom: statusHeadingEnd,
        }}
      >
        <h1 style={statusHeadingType}>{label}</h1>
      </div>
      {nav && (
        <nav
          aria-label="Sections"
          className="order-last -mb-px flex basis-full gap-6 self-stretch overflow-x-auto md:order-none md:basis-auto"
        >
          {sections.map((section) => (
            <React.Fragment key={section.label}>
              {renderLink({
                href: section.href,
                children: section.label,
                ...(section.current ? { "aria-current": "page" as const } : {}),
                className: cn(
                  "flex shrink-0 items-center border-b-2 py-2 text-base font-medium whitespace-nowrap md:py-0",
                  section.current
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                ),
              })}
            </React.Fragment>
          ))}
        </nav>
      )}
      {action && <div className="flex shrink-0 md:ml-auto">{action}</div>}
    </header>
  );
}
