import { ChevronRightIcon, PlusIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { isCountry } from "@poc/ui/lib/countries";
import { regionNoun } from "@poc/ui/lib/regions";
import { NoMatch } from "@poc/ui/patterns/empty-state";
import { ListAndDetail, type ListRow } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters, useListLoading } from "@poc/ui/react-router";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { AddPolicyDialog } from "../components/add-policy-dialog";
import { TimeHeader } from "../components/time-header";
import { policiesDataContext } from "../data/policies.server";
import type { ListedPolicy } from "../data/policies-data";
import {
  countryTemplates,
  regionTemplates,
} from "../lib/country-templates/index";
import { templateCode } from "../lib/country-templates/template";
import { isRegions } from "../lib/effective-policy";
import { policyNoun } from "../lib/nouns";
import { inText } from "../lib/place-names";
import { policyHref, policyName } from "../lib/policies";
import {
  policiesPage,
  policiesSearchFor,
  policiesSearchOf,
} from "../lib/policies-search";
import { sectionPaths } from "../lib/sections";
import { requirePolicies } from "../lib/sections.server";
import { templatesPath } from "../lib/template-table";

import type { Route } from "./+types/policies-list";

const withoutSlash = (pathname: string) => pathname.replace(/\/+$/, "");

export async function loader({ request, context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const policies = context.get(policiesDataContext);
  const [listed, accounts, { total: withoutRegion }] = await Promise.all([
    policies.listPolicies(),
    policies.listAccounts(),
    policies.workersWithoutRegion({ size: 1 }),
  ]);
  const { pathname, search: asked } = new URL(request.url);
  const search = policiesSearchOf(asked);
  return {
    listed,
    accounts,
    withoutRegion,
    withTemplate: [...countryTemplates, ...regionTemplates].map(templateCode),
    search,
    list: policiesPage(listed, search, withoutSlash(pathname)),
  };
}

export function meta() {
  return [{ title: "Policies" }];
}

/** Says what it's in, as its Country's may be on the page before. */
function rowOf(policy: ListedPolicy, kept: string): ListRow {
  const { country, accountId, accountName, workers } = policy;
  const place = policyName({ ...policy, accountId: null });
  const details = [
    isRegions(policy) && regionNoun(country!),
    accountId !== null && `In ${inText(place)}`,
    policy.accountArchived && "Archived Account",
    workers === 1 ? "1 Worker" : `${workers} Workers`,
  ];
  return {
    id: policy.id,
    href: policyHref(policy) + kept,
    title: accountId === null ? place : (accountName ?? "Unknown Account"),
    ...(country && isCountry(country) && { country }),
    details: [details.filter(Boolean).join(" · ")],
    badges: policy.newerTemplate && (
      <Badge tone="warning">Newer template</Badge>
    ),
  };
}

/** A line above the rows that opens what isn't a Policy. */
const lineClass =
  "flex items-center justify-between gap-3 border-b border-l-2 border-l-transparent py-2 pr-6 pl-5.5 text-sm hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:border-l-primary aria-[current=page]:bg-muted";

/** What an address asks the list for, to tell one list from another. */
const askedFor = (search: string) =>
  policiesSearchFor(policiesSearchOf(search));

export default function PoliciesList({ loaderData }: Route.ComponentProps) {
  const {
    listed,
    accounts,
    withoutRegion,
    withTemplate,
    search: shown,
    list,
  } = loaderData;
  const { pathname } = useLocation();
  const address = useAddressFilters();
  const [adding, setAdding] = useState(false);
  // Ahead of the rows while they load, which `shown` says.
  const asked = policiesSearchOf(address.search);
  const kept = policiesSearchFor(asked);
  const loading = useListLoading(address.search, askedFor);
  const at = withoutSlash(pathname);

  return (
    <>
      <TimeHeader
        action={
          <Button size="sm" onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden className="size-4" />
            Add a Policy
          </Button>
        }
      />
      <ListAndDetail
        noun={policyNoun}
        shows={at === sectionPaths.policies ? "list" : "record"}
        selected={listed.find((policy) => policyHref(policy) === at)?.id}
        backHref={sectionPaths.policies + kept}
        search={{
          query: asked.query,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Country, state, province or Account",
        }}
        notice={
          <>
            <Link to={templatesPath} className={lineClass}>
              Browse templates
              <ChevronRightIcon
                aria-hidden
                className="size-4 text-muted-foreground"
              />
            </Link>
            {withoutRegion > 0 && (
              <NavLink
                to={`${sectionPaths.policies}/no-region${kept}`}
                aria-label={`Workers with no Region, ${withoutRegion}`}
                className={lineClass}
              >
                Workers with no Region
                <Badge tone="warning" aria-hidden className="tabular-nums">
                  {withoutRegion}
                </Badge>
              </NavLink>
            )}
          </>
        }
        rows={list.policies.map((policy) => rowOf(policy, kept))}
        loading={loading}
        empty={
          <NoMatch
            noun={policyNoun}
            query={shown.query}
            onClear={() => address.change({ q: "" })}
          />
        }
        paging={{
          page: list.page,
          // Only while it loads: an address past the last page shows the last.
          asked: loading ? (asked.page ?? list.page) : list.page,
          pages: list.pages,
          size: list.size,
          total: list.total,
          // Names the first page too: with none, it's the open Policy's.
          href: (to) => pathname + policiesSearchFor({ ...asked, page: to }),
        }}
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link to={href} preventScrollReset={keepScroll} {...props} />
        )}
      >
        <Outlet />
      </ListAndDetail>
      <AddPolicyDialog
        accounts={accounts}
        listed={listed}
        withTemplate={withTemplate}
        open={adding}
        onOpenChange={setAdding}
      />
    </>
  );
}
