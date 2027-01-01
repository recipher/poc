import { IdentificationIcon } from "@heroicons/react/20/solid";
import type { AppSlug } from "@poc/chrome/apps";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import type { Noun } from "@poc/ui/lib/noun";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { useId } from "react";

import type { ManagedAccounts, Section } from "../data/sections.server";
import { offersChoice } from "../lib/account-filter";
import { AccountPanel, AccountSwitcher } from "./account-switcher";
import { MaintenanceBadge } from "./maintenance-badge";
import { HomeSection, QuickLink } from "./section";
import { Unavailable } from "./unavailable";

const linked = 4;

const accountNoun: Noun = {
  one: "Account",
  many: "Accounts",
  a: "an",
  it: "it",
};

export function AccountsSection({
  accounts,
  headed,
  maintenance,
  children,
}: {
  accounts: NonNullable<Section<ManagedAccounts>>;
  headed: boolean;
  maintenance: readonly AppSlug[];
  children?: React.ReactNode;
}) {
  const panelId = useId();
  if (accounts === "unavailable") {
    return (
      <HomeSection title="Accounts" headed={headed}>
        <Unavailable what="your Accounts" />
      </HomeSection>
    );
  }
  const { active, archived, scoped } = accounts;
  if (active.length + archived.length === 0) {
    return (
      <HomeSection title="Accounts" headed={headed}>
        <NothingYet
          icon={IdentificationIcon}
          noun={accountNoun}
          line="Accounts in your teams’ Countries and Regions appear here."
        />
      </HomeSection>
    );
  }
  const title = scoped?.name ?? "Accounts";
  const links = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <AccountLinks accounts={accounts} />
      <MaintenanceBadge app="account" apps={maintenance} />
    </div>
  );
  if (!offersChoice(active)) {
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
