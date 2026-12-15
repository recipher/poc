import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { CountrySelect } from "@poc/ui/components/country-select";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { NavLink, Outlet, useLocation, useSubmit } from "react-router";

import {
  AddPolicySetup,
  setupVariants,
} from "../components/add-policy-setup.prototype";
import { PrototypeSwitcher } from "../components/prototype-switcher";
import {
  policiesDataContext,
  type ListedPolicy,
  type PolicyAccount,
} from "../data/policies.server";
import { policyHref } from "../lib/policies";
import { requirePolicies } from "../lib/sections.server";

import type { Route } from "./+types/policies-list";

/** The Policies in use, listed, and the Accounts one may be added for. */
export async function loader({ context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const [listed, accounts] = await Promise.all([
    policies.listPolicies(),
    policies.listAccounts(),
  ]);
  return { listed, accounts };
}

/** A Country's name, or its code for one the platform doesn't know. */
const placeName = (country: string) =>
  isCountry(country) ? countryName(country) : country;

/** Whether `policy` matches what's typed, by its Country's or Account's name. */
function matches(policy: ListedPolicy, query: string) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  const name =
    policy.country === null
      ? "Default"
      : `${placeName(policy.country)} ${policy.accountName ?? ""}`;
  return name.toLowerCase().includes(wanted);
}

/** The Account select's value for no Account: a Select item can't be empty. */
const everyAccount = "every";

/**
 * Picks a Country and, optionally, an Account, and adds the Policy there,
 * or opens the one already there.
 */
function AddPolicyDialog({
  accounts,
  open,
  onOpenChange,
  onSetUp,
}: {
  accounts: PolicyAccount[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** PROTOTYPE: opens the set-up variants instead of adding it empty. */
  onSetUp: (country: string, accountId: string | null) => void;
}) {
  const id = useId();
  const submit = useSubmit();
  const [country, setCountry] = useState("");
  const [accountId, setAccountId] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a Policy</DialogTitle>
          <DialogDescription className="text-[13px]">
            It starts empty, changing nothing, until it sets a Type or a Leave
            year. An Account’s Policy sits under its Country’s, added too if
            there’s none.
          </DialogDescription>
        </DialogHeader>
        <form
          aria-label="Add a Policy"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!country) return;
            onOpenChange(false);
            void submit(
              { intent: "add-policy" },
              {
                method: "post",
                action: policyHref({ country, accountId: accountId || null }),
              },
            );
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-country`} className="text-sm font-medium">
              Country
            </label>
            <CountrySelect
              id={`${id}-country`}
              name="country"
              defaultValue={isCountry(country) ? country : undefined}
              required
              className="w-full"
              onValueChange={setCountry}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-account`} className="text-sm font-medium">
              Account
            </label>
            <Select
              value={accountId || everyAccount}
              onValueChange={(value) =>
                setAccountId(value === everyAccount ? "" : value)
              }
            >
              <SelectTrigger id={`${id}-account`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={everyAccount}>Every Account</SelectItem>
                {accounts
                  .filter((account) => !account.archived)
                  .map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            {/* PROTOTYPE: set it up in one go. */}
            <Button
              type="button"
              variant="outline"
              disabled={!country}
              onClick={() => {
                onOpenChange(false);
                onSetUp(country, accountId || null);
              }}
            >
              Set it up…
            </Button>
            <Button type="submit" disabled={!country}>
              Add
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Policies tab: the list of Policies down the side (the Default, then
 * each Country Policy with its Account Policies under it, each with how
 * many Workers it's a layer of), searched by Country or Account name,
 * beside the Policy open. Below `md` it shows one of them: the list at
 * `/policies`, a Policy's page anywhere else.
 */
export default function PoliciesList({ loaderData }: Route.ComponentProps) {
  const { listed, accounts } = loaderData;
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  // PROTOTYPE: the Policy being set up in one go.
  const [settingUp, setSettingUp] = useState<{
    country: string;
    accountId: string | null;
  }>();
  const selected = pathname.replace(/\/+$/, "") !== "/policies";

  const shown = listed.filter((policy) => {
    if (matches(policy, query)) return true;
    // A Country stays while any of its Accounts' Policies matches.
    return (
      policy.country !== null &&
      policy.accountId === null &&
      listed.some(
        (other) =>
          other.country === policy.country &&
          other.accountId !== null &&
          matches(other, query),
      )
    );
  });

  return (
    <div className="flex flex-1 flex-col gap-6 md:flex-row">
      <nav
        aria-label="Policies list"
        className={cn(
          "flex flex-col gap-3 md:flex md:w-72 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <SearchInput
          label="Search Policies"
          placeholder="Country or account"
          value={query}
          onSearch={setQuery}
        />
        {shown.length === 0 ? (
          <p className="px-2 text-sm text-muted-foreground">
            No Policies match{" "}
            <strong className="font-semibold text-foreground">{query}</strong>.
          </p>
        ) : (
          <ul className="flex flex-col">
            {shown.map((policy) => {
              const account = policy.accountId !== null;
              const name =
                policy.country === null
                  ? "Default"
                  : account
                    ? (policy.accountName ?? "Unknown account")
                    : placeName(policy.country);
              const workers =
                policy.workers === 1 ? "1 Worker" : `${policy.workers} Workers`;
              return (
                <li key={policy.id}>
                  <NavLink
                    to={policyHref(policy)}
                    aria-label={`${name}, ${workers}`}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/60",
                        account && "pl-6",
                        isActive && "bg-muted font-medium",
                      )
                    }
                  >
                    <span
                      className={cn(
                        "truncate",
                        policy.accountArchived && "text-muted-foreground",
                      )}
                    >
                      {name}
                    </span>
                    <span
                      aria-hidden
                      className="shrink-0 text-xs text-muted-foreground"
                    >
                      {policy.workers}
                    </span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        )}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setAdding(true)}
        >
          <PlusIcon aria-hidden className="size-4" />
          Add a Policy
        </Button>
        <AddPolicyDialog
          accounts={accounts}
          open={adding}
          onOpenChange={setAdding}
          onSetUp={(country, accountId) => setSettingUp({ country, accountId })}
        />
        {settingUp && (
          <AddPolicySetup
            {...settingUp}
            accountName={
              accounts.find(({ id }) => id === settingUp.accountId)?.name
            }
            listed={listed}
            onClose={() => setSettingUp(undefined)}
          />
        )}
        <PrototypeSwitcher variants={setupVariants} />
      </nav>
      <section className={cn("min-w-0 flex-1", !selected && "hidden md:block")}>
        <Outlet />
      </section>
    </div>
  );
}
