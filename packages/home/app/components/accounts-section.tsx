import type { AppSlug } from "@poc/chrome/apps";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { useId } from "react";

import type { ManagedAccounts, Section } from "../data/sections.server";
import { AccountPanel, AccountSwitcher } from "./account-switcher";
import { MaintenanceBadge } from "./maintenance-badge";
import { HomeSection, QuickLink } from "./section";
import { Unavailable } from "./unavailable";

/** The most Accounts that get a link each. */
const linked = 4;

/**
 * The Accounts the User manages: a switcher between them when there are
 * several, links to them in Account, then `children`, the section's panels,
 * for the Accounts and hats in `accounts.hats`.
 */
export function AccountsSection({
  accounts,
  headed,
  maintenance,
  children,
}: {
  accounts: NonNullable<Section<ManagedAccounts>>;
  /** Whether to show its heading. */
  headed: boolean;
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
  children?: React.ReactNode;
}) {
  const panelId = useId();
  if (accounts === "unavailable") {
    return (
      <HomeSection title="Accounts" headed={headed}>
        <Unavailable what="which Accounts you can use" />
      </HomeSection>
    );
  }
  const { active, scoped } = accounts;
  const title = scoped?.name ?? "Accounts";
  const links = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <AccountLinks accounts={accounts} />
      <MaintenanceBadge app="account" apps={maintenance} />
    </div>
  );
  if (active.length < 2) {
    return (
      <HomeSection title={title} headed={headed} bar={links}>
        {children}
      </HomeSection>
    );
  }
  const selected = scoped?.id ?? null;
  return (
    <HomeSection
      title={title}
      headed={headed}
      bar={
        <AccountSwitcher
          accounts={active}
          selected={selected}
          panelId={panelId}
        />
      }
    >
      <AccountPanel id={panelId} selected={selected}>
        {links}
        {children}
      </AccountPanel>
    </HomeSection>
  );
}

/**
 * The way to the Accounts in Account: to the one the page is narrowed to, to
 * each of a few, or to them all. The Archived ones only when they're all
 * there is.
 */
function AccountLinks({
  accounts: { active, archived, scoped },
}: {
  accounts: ManagedAccounts;
}) {
  if (scoped) {
    return (
      <QuickLink app="account" to={`/accounts/${scoped.id}`}>
        Open {scoped.name}
      </QuickLink>
    );
  }
  if (active.length > linked) {
    return (
      <QuickLink app="account" to="/">
        View all {active.length} Accounts
      </QuickLink>
    );
  }
  const all = active.length === 0;
  return (
    <ul className="flex flex-wrap items-center gap-2">
      {(all ? archived : active).map(({ id, name }) => (
        <li key={id}>
          <QuickLink
            app="account"
            to={`/accounts/${id}`}
            className="rounded-4xl border border-border px-2.5 py-1 hover:bg-muted"
          >
            {name}
            {all && <ArchivedBadge />}
          </QuickLink>
        </li>
      ))}
    </ul>
  );
}
