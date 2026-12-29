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
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { regionNoun, regionsOf } from "@poc/ui/lib/regions";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useSubmit } from "react-router";

import { CountryTemplateNote } from "../components/country-template-note";
import { NotReachedNote } from "../components/not-reached";
import { TimePage } from "../components/time-header";
import { PolicySetupWizard } from "../components/policy-setup-wizard";
import { policiesDataContext } from "../data/policies.server";
import type { ListedPolicy, PolicyAccount } from "../data/policies-data";
import {
  countryTemplates,
  regionTemplates,
} from "../lib/country-templates/index";
import { templateCode } from "../lib/country-templates/template";
import {
  isAccountsForCountry,
  isAccountsForRegion,
  isAtLayer,
  isCountrys,
  isRegions,
  isUnderCountrys,
} from "../lib/effective-policy";
import { possessive } from "../lib/place-names";
import { policyHref, policyName } from "../lib/policies";
import { requirePolicies } from "../lib/sections.server";
import { templateHref, templatesPath } from "../lib/template-table";

import type { Route } from "./+types/policies-list";

/**
 * The Policies in use, listed, the Accounts one may be added for, how many
 * Workers no Region Policy reaches for want of a Region, and which Countries
 * and Regions have a template.
 */
export async function loader({ context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const [listed, accounts, { total: withoutRegion }] = await Promise.all([
    policies.listPolicies(),
    policies.listAccounts(),
    policies.workersWithoutRegion({ size: 1 }),
  ]);
  return {
    listed,
    accounts,
    withoutRegion,
    withTemplate: [...countryTemplates, ...regionTemplates].map(templateCode),
  };
}

export function meta() {
  return [{ title: "Policies" }];
}

/** A Country's name, or its code for one the platform doesn't know. */
const placeName = (country: string) =>
  isCountry(country) ? countryName(country) : country;

/** How many Countries the list shows a page, each with its Accounts. */
const countriesPerPage = 6;

/**
 * `policies` split into pages of `countriesPerPage` Countries, each Country
 * with the Account and Region Policies under it. The Default stays above every page.
 */
function pagesOf(policies: ListedPolicy[]) {
  const top = policies.filter((policy) => policy.country === null);
  const countries: ListedPolicy[][] = [];
  for (const policy of policies) {
    if (policy.country === null) continue;
    const last = countries.at(-1);
    if (last?.[0]!.country === policy.country) last.push(policy);
    else countries.push([policy]);
  }
  const pages: ListedPolicy[][] = [];
  for (let at = 0; at < countries.length; at += countriesPerPage)
    pages.push([...top, ...countries.slice(at, at + countriesPerPage).flat()]);
  return pages.length > 0 ? pages : [top];
}

/**
 * Whether the list has `policy` under `other`: a Region's or an Account's
 * under its Country's, and an Account's for a Region under that Account's for
 * the whole Country too.
 */
const isListedUnder = (policy: ListedPolicy, other: ListedPolicy) =>
  policy.country === other.country &&
  (isCountrys(other)
    ? isUnderCountrys(policy)
    : isAccountsForCountry(other) &&
      isAccountsForRegion(policy) &&
      policy.accountId === other.accountId);

/** Whether `policy` matches what's typed, by its Country's, Region's or Account's name. */
function matches(policy: ListedPolicy, query: string) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  const name =
    policy.country === null
      ? "Default"
      : [
          placeName(policy.country),
          policy.region === null
            ? ""
            : policyName({ ...policy, accountId: null }),
          policy.accountName ?? "",
        ].join(" ");
  return name.toLowerCase().includes(wanted);
}

/** A layer a Policy may be added at. */
interface NewLayer {
  country: string;
  region: string | null;
  accountId: string | null;
}

/** The Account select's value for no Account: a Select item can't be empty. */
const everyAccount = "every";

/**
 * Picks a Country and, optionally, one of its Regions, an Account or both, and
 * adds the Policy there, empty, or opens the one already there; or, for a
 * layer with no Policy, or one that sets nothing, goes on to set it up in one go with `onSetUp`. For a
 * Region with none, it first lists the Accounts it won't reach.
 */
function AddPolicyDialog({
  accounts,
  listed,
  withTemplate,
  open,
  onOpenChange,
  onSetUp,
}: {
  accounts: PolicyAccount[];
  listed: ListedPolicy[];
  /** The Countries and Regions with a template, by code. */
  withTemplate: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSetUp: (layer: NewLayer) => void;
}) {
  const id = useId();
  const submit = useSubmit();
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [accountId, setAccountId] = useState("");
  const layer: NewLayer = {
    country,
    region: region || null,
    accountId: accountId || null,
  };
  const regions = isCountry(country) ? regionsOf(country) : [];
  const noun = regionNoun(isCountry(country) ? country : undefined);
  const inUse = listed.find(isAtLayer(layer));
  const setAlready = inUse !== undefined && !inUse.empty;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a Policy</DialogTitle>
          <DialogDescription className="text-[13px]">
            It starts empty, changing nothing, until it sets a Type or a Leave
            year. A Region’s or an Account’s Policy sits under its Country’s,
            added too if there’s none. Set it up to make its changes in one go.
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
                action: policyHref(layer),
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
              onValueChange={(chosen) => {
                setCountry(chosen);
                setRegion("");
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-region`} className="text-sm font-medium">
              {noun}
            </label>
            <Combobox
              // A new Country starts with none chosen.
              key={country}
              id={`${id}-region`}
              options={regions.map(({ code, name }) => ({
                value: code,
                label: name,
              }))}
              none="The whole Country"
              searchPlaceholder="Search by name"
              disabled={regions.length === 0}
              onValueChange={setRegion}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-account`} className="text-sm font-medium">
              Account
            </label>
            <Select
              value={layer.accountId ?? everyAccount}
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
          {!inUse && (
            <>
              <CountryTemplateNote
                layer={layer}
                listed={listed}
                hasTemplate={withTemplate.includes(country)}
              />
              <NotReachedNote listed={listed} region={layer} />
            </>
          )}
          {withTemplate.includes(region || country) && (
            <Link
              to={templateHref(layer)}
              className="w-fit text-[13px] underline underline-offset-2"
            >
              Read {possessive(policyName({ ...layer, accountId: null }))}{" "}
              template
            </Link>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!country || setAlready}
              title={setAlready ? "There’s a Policy there already" : undefined}
              onClick={() => {
                onOpenChange(false);
                onSetUp(layer);
              }}
            >
              Set it up…
            </Button>
            <Button type="submit" disabled={!country}>
              {inUse ? "Open" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Policies Section: the list of Policies down the side (the Default, then
 * each Country Policy with its Account Policies, each with that Account's for
 * its Regions, and its Region Policies under it, marked as theirs, each with how many Workers
 * it's a layer of, and whether its template has a newer version), searched by
 * Country, Region or Account name, then the Workers no Region Policy reaches
 * for want of a Region, if any, beside the Policy open. Below `md` it shows
 * one of them: the list at
 * `/policies`, a Policy's page anywhere else.
 */
export default function PoliciesList({ loaderData }: Route.ComponentProps) {
  const { listed, accounts, withoutRegion, withTemplate } = loaderData;
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [settingUp, setSettingUp] = useState<NewLayer>();
  const selected = pathname.replace(/\/+$/, "") !== "/policies";
  // Opens on the page with the Policy open, if it's listed.
  const [page, setPage] = useState(() => {
    const at = pagesOf(listed).findIndex((onPage) =>
      onPage.some(
        (policy) =>
          policy.country !== null &&
          pathname.replace(/\/+$/, "") === policyHref(policy),
      ),
    );
    return at < 0 ? 1 : at + 1;
  });

  // A Policy stays while any listed under it matches.
  const shown = listed.filter(
    (policy) =>
      matches(policy, query) ||
      listed.some(
        (other) => isListedUnder(other, policy) && matches(other, query),
      ),
  );
  const pages = pagesOf(shown);
  const current = Math.min(page, pages.length);

  return (
    <TimePage className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
      <nav
        aria-label="Policies list"
        className={cn(
          "flex flex-col gap-3 md:flex md:w-80 md:shrink-0 md:border-r md:py-6 md:pr-6",
          selected && "hidden",
        )}
      >
        <SearchInput
          label="Search Policies"
          placeholder="Country, state, province or account"
          value={query}
          onSearch={(typed) => {
            setQuery(typed);
            setPage(1);
          }}
        />
        {shown.length === 0 ? (
          <p className="px-2.5 text-sm text-muted-foreground">
            No Policies match{" "}
            <strong className="font-semibold text-foreground">{query}</strong>.
          </p>
        ) : (
          <ul className="flex flex-col">
            {pages[current - 1]!.map((policy) => {
              const under = listed.filter((other) =>
                isListedUnder(policy, other),
              ).length;
              const name =
                policy.country === null
                  ? "Default"
                  : isAccountsForCountry(policy)
                    ? (policy.accountName ?? "Unknown account")
                    : policyName(policy, policy.accountName);
              // Else a Region's looks like the Accounts' above it.
              const region = isRegions(policy)
                ? regionNoun(policy.country!)
                : undefined;
              const workers =
                policy.workers === 1 ? "1 Worker" : `${policy.workers} Workers`;
              return (
                <li key={policy.id}>
                  <NavLink
                    to={policyHref(policy)}
                    // Only the Policy open: not its Country above an Account.
                    end
                    aria-label={`${name}, ${region ? `${region}, ` : ""}${workers}${policy.newerTemplate ? ", newer template" : ""}`}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-muted/60",
                        under === 1 && "pl-6.5",
                        under === 2 && "pl-10.5",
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
                      {region && (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          {region}
                        </span>
                      )}
                    </span>
                    {policy.newerTemplate && (
                      <span
                        aria-hidden
                        className="ml-auto shrink-0 rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                      >
                        Newer template
                      </span>
                    )}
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
        {pages.length > 1 && (
          <Pager
            label="Pages of Countries"
            page={current}
            pages={pages.length}
            href={String}
            renderLink={({ href, ...props }) => (
              <button
                type="button"
                {...props}
                onClick={() => setPage(Number(href))}
              />
            )}
          />
        )}
        {withoutRegion > 0 && (
          <NavLink
            to="/policies/no-region"
            aria-label={`Workers with no Region, ${withoutRegion}`}
            className={({ isActive }) =>
              cn(
                "flex items-center justify-between gap-2 rounded-md border border-amber-300 px-2.5 py-2 text-sm hover:bg-muted/60",
                isActive && "bg-muted font-medium",
              )
            }
          >
            Workers with no Region
            <span aria-hidden className="text-xs text-muted-foreground">
              {withoutRegion}
            </span>
          </NavLink>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden className="size-4" />
            Add a Policy
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link to={templatesPath}>Browse templates</Link>
          </Button>
        </div>
        <AddPolicyDialog
          accounts={accounts}
          listed={listed}
          withTemplate={withTemplate}
          open={adding}
          onOpenChange={setAdding}
          onSetUp={setSettingUp}
        />
        {settingUp && (
          <PolicySetupWizard
            {...settingUp}
            title={policyName(
              settingUp,
              accounts.find(({ id }) => id === settingUp.accountId)?.name,
            )}
            listed={listed}
            onClose={() => setSettingUp(undefined)}
          />
        )}
      </nav>
      <section
        className={cn("min-w-0 flex-1 md:py-6", !selected && "hidden md:block")}
      >
        <Outlet />
      </section>
    </TimePage>
  );
}
