import { cn } from "@poc/ui/lib/utils";
import { type KeyboardEvent, useRef } from "react";
import { Link } from "react-router";

import type { NamedAccount } from "../data/sections.server";

/** The id of the tab for the Account `id`, `null` for all of them. */
const tabId = (id: string | null) => `account-tab-${id ?? "all"}`;

/**
 * Tabs that narrow the section to one of `accounts`, or to none for all of
 * them, kept in the address as `?account=<id>`. They're links, so each opens
 * in a tab of its own too, and works before the page hydrates. By keyboard,
 * arrows only move between them, as each choice loads the page's data.
 */
export function AccountSwitcher({
  accounts,
  selected,
  panelId,
}: {
  accounts: readonly NamedAccount[];
  /** The id of the Account chosen, or `null` for all of them. */
  selected: string | null;
  /** The element that shows what's chosen, an `AccountPanel`. */
  panelId: string;
}) {
  const list = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === " ") {
      // A tab is chosen by Space as well, which a link isn't.
      event.preventDefault();
      event.currentTarget.click();
      return;
    }
    const tabs = [
      ...(list.current?.querySelectorAll<HTMLElement>("[role=tab]") ?? []),
    ];
    const at = tabs.indexOf(event.currentTarget);
    const to = {
      ArrowRight: (at + 1) % tabs.length,
      ArrowLeft: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    tabs[to].focus();
  }

  return (
    <div
      ref={list}
      role="tablist"
      aria-label="Account"
      className="flex flex-wrap items-center gap-1"
    >
      {[{ id: null, name: "All Accounts" }, ...accounts].map(({ id, name }) => (
        <Link
          key={id}
          id={tabId(id)}
          role="tab"
          aria-selected={id === selected}
          aria-controls={panelId}
          tabIndex={id === selected ? 0 : -1}
          to={{ search: id === null ? "" : `?account=${id}` }}
          preventScrollReset
          onKeyDown={onKeyDown}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            id === selected
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {name}
        </Link>
      ))}
    </div>
  );
}

/** What the `AccountSwitcher` with this `id` as its `panelId` has chosen. */
export function AccountPanel({
  id,
  selected,
  children,
}: {
  id: string;
  selected: string | null;
  children: React.ReactNode;
}) {
  return (
    <div
      id={id}
      role="tabpanel"
      aria-labelledby={tabId(selected)}
      className="flex flex-col gap-6"
    >
      {children}
    </div>
  );
}
