import * as React from "react";

import { cn } from "../lib/utils";

/**
 * What the TabBar hands the router's link: where it goes, its label, whether
 * it's the current page, and its classes. The link must pass them all on.
 */
export interface TabLinkProps {
  href: string;
  children: React.ReactNode;
  "aria-current"?: "page";
  className: string;
}

/**
 * A tab without a page: it shows greyed, as text that can't be followed or
 * focused.
 */
export interface DisabledTab {
  label: string;
  disabled: true;
}

/**
 * One tab: its label, its page's address, and whether it's that page. Or a
 * `DisabledTab`.
 */
export type Tab =
  | { label: string; href: string; current: boolean; disabled?: false }
  | DisabledTab;

/**
 * A row of tabs, each a link to its own page, in a `nav` labelled `label`,
 * the current one underlined and marked `aria-current="page"`. Links, not
 * Radix Tabs: following one changes the address, so `tablist`/`tabpanel`
 * semantics would be wrong. `renderLink` renders each with the App's own
 * router's link, so this package needn't know the router. A disabled tab is a
 * `span` marked `aria-disabled`, never a link, so a bar whose tabs are all
 * disabled needs no `renderLink`.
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
