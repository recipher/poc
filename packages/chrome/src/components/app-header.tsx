import * as React from "react";

import type { TabLinkProps } from "@poc/ui/components/tab-bar";
import { useCurrentInView } from "@poc/ui/hooks/use-current-in-view";
import { cn } from "@poc/ui/lib/utils";

import { statusHeadingPadding, statusHeadingType } from "../status-page";

export interface AppSection {
  label: string;
  href: string;
  current: boolean;
}

export interface SectionEntry {
  label: string;
  path: string;
  keep?: (search: string) => string;
}

const isIn = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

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
 * From `md`, the heading and action match a list column's box (`md:w-list-column`,
 * `md:pr-6`, transparent `md:border-r`) so the action ends where the column's
 * Filter button does, below it, and Sections start directly above the second column. Heading type and
 * row padding come from `status-page.ts` to match loading and error pages.
 * Sections too many to fit scroll, to the current one first.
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
  const strip = useCurrentInView(
    sections?.find((section) => section.current)?.label,
  );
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
        // eslint-disable-next-line poc/no-list-column -- It lines up with the Pattern's column.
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
          ref={strip}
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
