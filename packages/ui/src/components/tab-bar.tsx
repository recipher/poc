import * as React from "react";

import { cn } from "../lib/utils";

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
  | { label: string; href: string; current: boolean; disabled?: false }
  | DisabledTab;

/** Links, not Radix Tabs: navigating changes the URL, so `tablist`/`tabpanel` semantics would be wrong. */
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
  return (
    <nav aria-label={label} className="flex gap-6 border-b">
      {tabs.map((tab) => (
        <React.Fragment key={tab.label}>
          {tab.disabled || !renderLink ? (
            <span
              aria-disabled="true"
              className="-mb-px cursor-not-allowed border-b-2 border-transparent py-2 text-sm font-medium text-muted-foreground/50"
            >
              {tab.label}
            </span>
          ) : (
            renderLink({
              href: tab.href,
              children: tab.label,
              ...(tab.current ? { "aria-current": "page" as const } : {}),
              className: cn(
                "-mb-px border-b-2 py-2 text-sm font-medium",
                tab.current
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
              ),
            })
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
