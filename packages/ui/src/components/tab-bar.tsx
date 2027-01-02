import * as React from "react";

import { useCurrentInView } from "../hooks/use-current-in-view";
import { cn } from "../lib/utils";
import { Count } from "./count";

export interface TabLinkProps {
  href: string;
  children: React.ReactNode;
  "aria-current"?: "page";
  className: string;
}

export interface DisabledTab {
  label: string;
  disabled: true;
}

export type Tab =
  | {
      label: string;
      href: string;
      current: boolean;
      /** How many are behind it, in a `Count`. */
      count?: number;
      disabled?: false;
    }
  | DisabledTab;

/**
 * The Sections of a page or record, each at its own address. They're links, not
 * Radix Tabs: navigating changes the URL, so `tablist`/`tabpanel` semantics would
 * be wrong. `renderLink` draws the App's own link. For two or more ways to see the
 * same content use a `ViewSwitch`. Tabs too many to fit scroll, to the current one
 * first.
 */
export function TabBar({
  label,
  tabs,
  renderLink,
}:
  | {
      label: string;
      tabs: Tab[];
      renderLink: (props: TabLinkProps) => React.ReactElement;
    }
  | { label: string; tabs: DisabledTab[]; renderLink?: undefined }) {
  const strip = useCurrentInView(
    tabs.find((tab) => !tab.disabled && tab.current)?.label,
  );
  return (
    <div className="border-b">
      <nav
        ref={strip}
        aria-label={label}
        className="-mb-px flex gap-6 overflow-x-auto"
      >
        {tabs.map((tab) => (
          <React.Fragment key={tab.label}>
            {tab.disabled || !renderLink ? (
              <span
                aria-disabled="true"
                className="shrink-0 cursor-not-allowed border-b-2 border-transparent py-2 text-sm font-medium whitespace-nowrap text-muted-foreground/50"
              >
                {tab.label}
              </span>
            ) : (
              renderLink({
                href: tab.href,
                children: (
                  <>
                    {tab.label}
                    <Count of={tab.count ?? 0} />
                  </>
                ),
                ...(tab.current ? { "aria-current": "page" as const } : {}),
                className: cn(
                  "shrink-0 border-b-2 py-2 text-sm font-medium whitespace-nowrap",
                  tab.current
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                ),
              })
            )}
          </React.Fragment>
        ))}
      </nav>
    </div>
  );
}
