import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Flag } from "@poc/ui/components/flag";
import { Label } from "@poc/ui/components/label";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { BackLink } from "@poc/ui/patterns/back-link";
import { NoMatch } from "@poc/ui/patterns/empty-state";
import { cleared, type Filter, Filters, inUse } from "@poc/ui/patterns/filters";
import { useAddressFilters } from "@poc/ui/react-router";
import { Fragment, useId } from "react";
import { Link, type ShouldRevalidateFunctionArgs } from "react-router";

import { GradeBadge } from "../components/grade-badge";
import { PlainCell, PlainHead, PlainRow } from "../components/plain-table";
import { TimePage } from "../components/time-header";
import { policiesDataContext } from "../data/policies.server";
import { templatesPageData } from "../data/templates-page.server";
import {
  gradeNames,
  templateTypeKeys,
  templateTypes,
} from "../lib/country-templates/template";
import { templateNoun } from "../lib/nouns";
import { possessive } from "../lib/place-names";
import { policyHref } from "../lib/policies";
import { sectionPaths } from "../lib/sections";
import { requirePolicies } from "../lib/sections.server";
import {
  isNarrowed,
  narrowed,
  type PlaceWithoutTemplate,
  tableSearchFor,
  tableSearchOf,
  templateHref,
  type TemplateRow,
  withoutIn,
} from "../lib/template-table";

import type { Route } from "./+types/templates";

export async function loader({ context }: Route.LoaderArgs) {
  await requirePolicies(context);
  return templatesPageData(context.get(policiesDataContext));
}

/** Searching, filtering and opening a Country only change what's shown of what's here. */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search !== nextUrl.search
    ? false
    : defaultShouldRevalidate;
}

export function meta() {
  return [{ title: "Templates" }];
}

const offered: readonly Filter[] = [
  {
    kind: "select",
    name: "grade",
    label: "Grade",
    all: "Any grade",
    options: Object.entries(gradeNames).map(([value, label]) => ({
      value,
      label,
    })),
  },
  {
    kind: "select",
    name: "policy",
    label: "Policy",
    all: "With a Policy or without",
    options: [
      { value: "yes", label: "Has a Policy" },
      { value: "no", label: "No Policy yet" },
    ],
  },
];

const cell = "border-b px-3 py-2";
const heading = cn(
  cell,
  "sticky left-0 z-10 bg-background transition-colors group-hover:bg-muted",
);

function RowCells({
  row,
  faint = false,
}: {
  row: TemplateRow;
  faint?: boolean;
}) {
  return (
    <>
      {templateTypeKeys.map((key) => (
        <PlainCell
          key={key}
          className={cn(
            cell,
            (faint || row.figures[key] === null) && "text-muted-foreground",
          )}
        >
          {row.figures[key] ?? (row.region ? "As Country" : "–")}
        </PlainCell>
      ))}
      <PlainCell className={cell}>
        <GradeBadge grade={row.grade} />
      </PlainCell>
      <PlainCell className={cell}>
        {row.hasPolicy ? (
          <Link
            to={policyHref({ ...row, accountId: null })}
            aria-label={`Open ${possessive(row.name)} Policy`}
            className="underline underline-offset-2"
          >
            Open
          </Link>
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </PlainCell>
    </>
  );
}

function WithoutRow({ name, why }: PlaceWithoutTemplate) {
  return (
    <PlainRow className="group text-muted-foreground">
      <PlainHead scope="row" className={cn(heading, "font-normal")}>
        {name}
      </PlainHead>
      <PlainCell colSpan={templateTypeKeys.length + 2} className={cell}>
        {why}
      </PlainCell>
    </PlainRow>
  );
}

/**
 * Every Country and Region template in one table across the page, a column a
 * Type, so that Countries can be compared: a Country's Regions fold under it,
 * and each opens on its own page. What's searched, filtered and opened is
 * kept in the address, and in that of any template opened from it, so coming
 * back finds the table as it was.
 */
export default function Templates({ loaderData }: Route.ComponentProps) {
  const { lawAsOf, groups, countriesWithout, regionsWithout } = loaderData;
  const withoutId = useId();
  const address = useAddressFilters();
  const search = tableSearchOf(address.search);
  const kept = tableSearchFor(search);
  const narrowing = isNarrowed(search);
  const values = { grade: search.grade, policy: search.policy };
  const shown = narrowed(groups, search);
  const without = withoutIn([...countriesWithout, ...regionsWithout], search);
  const all = groups.flatMap(({ country, regions }) => [country, ...regions]);
  const count = (is: (row: TemplateRow) => boolean) => all.filter(is).length;
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <BackLink
        place="Policies"
        renderLink={(props) => <Link to={sectionPaths.policies} {...props} />}
      />
      <header>
        <h2 id="templates" className="text-xl font-semibold">
          Templates
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {`The least the law gives in ${groups.length} Countries and ${all.length - groups.length} of their Regions, as of ${formatDate(lawAsOf)}. ${count(({ hasPolicy }) => hasPolicy)} have a Policy, and ${count(({ grade }) => grade === "workaround")} need a workaround. Nobody has reviewed them legally.`}
        </p>
      </header>
      <div className="max-w-md">
        <Filters
          noun={templateNoun}
          search={{
            query: search.query,
            onSearch: (typed) => address.change({ q: typed.trim() }),
            placeholder: "Country or Region",
          }}
          offered={offered}
          values={values}
          onChange={address.change}
        />
      </div>
      {shown.length === 0 && without.length === 0 ? (
        <NoMatch
          noun={templateNoun}
          query={search.query}
          filters={inUse(offered, values)}
          onClear={() => address.change({ q: "", ...cleared(offered) })}
        />
      ) : (
        <div className="isolate">
          <Table
            aria-labelledby="templates"
            className="min-w-5xl border-separate border-spacing-0"
          >
            <TableHeader>
              <PlainRow>
                <PlainHead
                  scope="col"
                  className="sticky left-0 z-10 min-w-40 border-b bg-background px-3 py-2 text-xs text-muted-foreground sm:min-w-52"
                >
                  Country or Region
                </PlainHead>
                {[
                  ...templateTypeKeys.map((key) =>
                    templateTypes[key].name.replace(" leave", ""),
                  ),
                  "Grade",
                  "Policy",
                ].map((name) => (
                  <PlainHead
                    key={name}
                    scope="col"
                    className="border-b px-3 py-2 text-xs text-muted-foreground"
                  >
                    {name}
                  </PlainHead>
                ))}
              </PlainRow>
            </TableHeader>
            <TableBody>
              {shown.map(({ country, regions, matches }) => {
                const code = country.country;
                const opened = search.open.includes(code);
                return (
                  <Fragment key={code}>
                    <PlainRow className="group hover:bg-muted has-aria-expanded:bg-transparent hover:has-aria-expanded:bg-muted">
                      <PlainHead
                        scope="row"
                        className={cn(heading, "font-medium")}
                      >
                        <span className="flex items-center gap-2">
                          <Flag
                            country={code}
                            decorative
                            className="h-3.5 w-auto shrink-0"
                          />
                          <Link
                            to={templateHref(country) + kept}
                            className="hover:underline"
                          >
                            {country.name}
                          </Link>
                        </span>
                        {/* What's searched for or filtered shows them anyway. */}
                        {regions.length > 0 && !narrowing && (
                          <button
                            type="button"
                            aria-expanded={opened}
                            className="mt-0.5 flex items-center text-left text-xs font-normal text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              address.change({
                                open: (opened
                                  ? search.open.filter((one) => one !== code)
                                  : [...search.open, code]
                                ).join(","),
                              })
                            }
                          >
                            {opened ? (
                              <ChevronDownIcon
                                aria-hidden
                                className="size-4 shrink-0"
                              />
                            ) : (
                              <ChevronRightIcon
                                aria-hidden
                                className="size-4 shrink-0"
                              />
                            )}
                            {regions.length} with law of their own
                          </button>
                        )}
                      </PlainHead>
                      <RowCells row={country} faint={!matches} />
                    </PlainRow>
                    {(narrowing || opened) &&
                      regions.map((region) => (
                        <PlainRow
                          key={region.region}
                          className="group hover:bg-muted has-aria-expanded:bg-transparent hover:has-aria-expanded:bg-muted"
                        >
                          <PlainHead
                            scope="row"
                            className={cn(heading, "pl-9 font-normal")}
                          >
                            <Link
                              to={templateHref(region) + kept}
                              className="hover:underline"
                            >
                              {region.name}
                            </Link>
                          </PlainHead>
                          <RowCells row={region} />
                        </PlainRow>
                      ))}
                  </Fragment>
                );
              })}
              {without.map((place) => (
                <WithoutRow key={place.name} {...place} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex items-start gap-2">
        <Checkbox
          id={withoutId}
          className="mt-0.5"
          checked={search.without}
          onCheckedChange={(checked) =>
            address.change({ without: checked === true })
          }
        />
        <Label htmlFor={withoutId} className="leading-5 font-normal">
          Show the {countriesWithout.length} Countries and{" "}
          {regionsWithout.length} Regions we looked at that have no template,
          and why
        </Label>
      </div>
    </TimePage>
  );
}
