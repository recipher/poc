import * as React from "react";

import type { TabLinkProps } from "@poc/ui/components/tab-bar";
import { cn } from "@poc/ui/lib/utils";

import { statusHeadingPadding, statusHeadingType } from "../status-page";

/** One of an App's Sections: its label, its address, and whether it's current. */
export interface AppSection {
  label: string;
  href: string;
  current: boolean;
}

/**
 * One of an App's Sections as the App lists them: its label, its path, and
 * the query its link keeps from a page in it, `keep` (none by default).
 */
export interface SectionEntry {
  label: string;
  path: string;
  keep?: (search: string) => string;
}

/** Whether `pathname` is the page at `path` or a page below it. */
const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/**
 * `entries` as `AppHeader`'s Sections at the page `pathname` and `search`:
 * each current while the page is in it, its link keeping its own query
 * only while it's current. `current` is the entry the page is in, from
 * which an App chooses its action.
 */
export function sectionsAt<Entry extends SectionEntry>(
  entries: readonly Entry[],
  { pathname, search }: { pathname: string; search: string },
): { sections: AppSection[]; current: Entry | undefined } {
  const current = entries.find(({ path }) => isIn(pathname, path));
  return {
    sections: entries.map((entry) => ({
      label: entry.label,
      href:
        entry === current
          ? `${entry.path}${entry.keep?.(search) ?? ""}`
          : entry.path,
      current: entry === current,
    })),
    current,
  };
}

/**
 * An App's App header, inside the frame below the Shell header: the App's
 * `label` as the page's only `h1`, beside it at most one `action` (a primary
 * button), then its Sections, in a `nav` labelled "Sections" shown only for
 * more than one. A full-width 1px line closes it, which the current
 * Section's underline sits on. It doesn't stick.
 *
 * From `md`, the heading and action take a list column's box: its width
 * (`md:w-list-column`, the `@poc/ui` token every list column takes), its
 * `md:pr-6`, and its 1px divider as a transparent `md:border-r`. The action
 * is pushed to the box's right, so its right edge sits exactly above a list
 * column's search box's, and the Sections start directly above an App's
 * second column. Nothing sits at the far right. A
 * long label wraps rather than pushing into the action, and the action and
 * the Sections' text line up with the heading's bottom, not its middle: the
 * Sections still run down to the line, padded by the heading row's bottom.
 *
 * The heading takes the status page heading's type and its row's padding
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
      className="flex flex-wrap items-end gap-x-6 border-b md:flex-nowrap"
      style={
        {
          paddingInline: statusHeadingPadding.inline,
          "--heading-bottom": statusHeadingPadding.bottom,
        } as React.CSSProperties
      }
    >
      <div
        className="flex min-w-0 flex-1 items-end justify-between gap-4 md:w-list-column md:flex-none md:border-r md:border-transparent md:pr-6"
        style={{
          paddingTop: statusHeadingPadding.top,
          paddingBottom: statusHeadingPadding.bottom,
        }}
      >
        <h1 className="min-w-0 break-words" style={statusHeadingType}>
          {label}
        </h1>
        {action && <div className="flex shrink-0">{action}</div>}
      </div>
      {nav && (
        <nav
          aria-label="Sections"
          className="-mb-px flex basis-full gap-6 self-stretch overflow-x-auto md:basis-auto"
        >
          {sections.map((section) => (
            <React.Fragment key={section.label}>
              {renderLink({
                href: section.href,
                children: section.label,
                ...(section.current ? { "aria-current": "page" as const } : {}),
                className: cn(
                  "flex shrink-0 items-center border-b-2 py-2 text-base font-medium whitespace-nowrap md:items-end md:pt-0 md:pb-[var(--heading-bottom)]",
                  section.current
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                ),
              })}
            </React.Fragment>
          ))}
        </nav>
      )}
    </header>
  );
}
