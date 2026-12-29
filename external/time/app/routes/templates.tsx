import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { Fragment } from "react";
import {
  Link,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useNavigate,
} from "react-router";

import { BackLink } from "../components/back-link";
import { GradeBadge } from "../components/grade-badge";
import { TimePage } from "../components/time-header";
import { policiesDataContext } from "../data/policies.server";
import { templatesPageData } from "../data/templates-page.server";
import {
  gradeNames,
  templateTypeKeys,
  templateTypes,
} from "../lib/country-templates/template";
import { shortDayText } from "../lib/days";
import { tickClass } from "../lib/dialog-form";
import { possessive } from "../lib/place-names";
import { policyHref } from "../lib/policies";
import { sectionPaths } from "../lib/sections";
import { requirePolicies } from "../lib/sections.server";
import {
  isNarrowed,
  narrowed,
  type PlaceWithoutTemplate,
  type TableSearch,
  tableSearchFor,
  tableSearchOf,
  templateHref,
  type TemplateRow,
  withoutIn,
} from "../lib/template-table";

import type { Route } from "./+types/templates";

/** Every Country and Region template, no more of each than its row shows. */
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

/** The Select's value for no filter: an item can't be empty. */
const any = "any";

/** One filter, whose first choice is none. */
function Filter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: Record<T, string>;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <Select
      value={value ?? any}
      onValueChange={(chosen) =>
        onChange(chosen === any ? undefined : (chosen as T))
      }
    >
      <SelectTrigger aria-label={label} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={any}>{label}: any</SelectItem>
        {(Object.entries(options) as [T, string][]).map(([option, name]) => (
          <SelectItem key={option} value={option}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const cell = "border-b px-3 py-2 align-top";
/** The names' column, which stays in view as the table scrolls sideways. */
const heading = cn(
  cell,
  "sticky left-0 z-10 bg-background text-left group-hover:bg-muted",
);

/** What a template's row shows after its name, `faint` where only a Region of it matches. */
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
        <td
          key={key}
          className={cn(
            cell,
            "text-[13px]",
            (faint || row.figures[key] === null) && "text-muted-foreground",
          )}
        >
          {row.figures[key] ?? (row.region ? "As Country" : "–")}
        </td>
      ))}
      <td className={cell}>
        <GradeBadge grade={row.grade} />
      </td>
      <td className={cn(cell, "text-[13px]")}>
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
      </td>
    </>
  );
}

function WithoutRow({ name, why }: PlaceWithoutTemplate) {
  return (
    <tr className="group text-muted-foreground">
      <th scope="row" className={cn(heading, "font-normal")}>
        {name}
      </th>
      <td
        colSpan={templateTypeKeys.length + 2}
        className={cn(cell, "text-[13px]")}
      >
        {why}
      </td>
    </tr>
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
  const { search: address } = useLocation();
  const navigate = useNavigate();
  const search = tableSearchOf(address);
  const kept = tableSearchFor(search);
  const show = (changes: Partial<TableSearch>) =>
    void navigate(
      { search: tableSearchFor({ ...search, ...changes }) },
      { replace: true, preventScrollReset: true },
    );
  const narrowing = isNarrowed(search);
  const shown = narrowed(groups, search);
  const without = withoutIn([...countriesWithout, ...regionsWithout], search);
  const all = groups.flatMap(({ country, regions }) => [country, ...regions]);
  const count = (is: (row: TemplateRow) => boolean) => all.filter(is).length;
  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <BackLink to={sectionPaths.policies}>Policies</BackLink>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="templates" className="text-lg font-semibold">
            Templates
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {`The least the law gives in ${groups.length} Countries and ${all.length - groups.length} of their Regions, as of ${shortDayText(lawAsOf)}. ${count(({ hasPolicy }) => hasPolicy)} have a Policy, and ${count(({ grade }) => grade === "workaround")} need a workaround. Nobody has reviewed them legally.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SearchInput
            label="Search templates"
            placeholder="Country or Region"
            className="w-56"
            value={search.query}
            onSearch={(query) => show({ query })}
          />
          <Filter
            label="Grade"
            value={search.grade}
            options={gradeNames}
            onChange={(grade) => show({ grade })}
          />
          <Filter
            label="Policy"
            value={search.policy}
            options={{ yes: "Has a Policy", no: "No Policy yet" }}
            onChange={(policy) => show({ policy })}
          />
        </div>
      </header>
      <div className="isolate overflow-x-auto">
        <table
          aria-labelledby="templates"
          className="w-full min-w-5xl border-separate border-spacing-0 text-sm"
        >
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-40 border-b bg-background px-3 py-2 font-medium sm:min-w-52"
              >
                Country or Region
              </th>
              {[
                ...templateTypeKeys.map((key) =>
                  templateTypes[key].name.replace(" leave", ""),
                ),
                "Grade",
                "Policy",
              ].map((name) => (
                <th
                  key={name}
                  scope="col"
                  className="border-b px-3 py-2 font-medium"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ country, regions, matches }) => {
              const code = country.country;
              const opened = search.open.includes(code);
              return (
                <Fragment key={code}>
                  <tr className="group hover:bg-muted">
                    <th scope="row" className={cn(heading, "font-medium")}>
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
                            show({
                              open: opened
                                ? search.open.filter((one) => one !== code)
                                : [...search.open, code],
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
                    </th>
                    <RowCells row={country} faint={!matches} />
                  </tr>
                  {(narrowing || opened) &&
                    regions.map((region) => (
                      <tr key={region.region} className="group hover:bg-muted">
                        <th
                          scope="row"
                          className={cn(heading, "pl-9 font-normal")}
                        >
                          <Link
                            to={templateHref(region) + kept}
                            className="hover:underline"
                          >
                            {region.name}
                          </Link>
                        </th>
                        <RowCells row={region} />
                      </tr>
                    ))}
                </Fragment>
              );
            })}
            {without.map((place) => (
              <WithoutRow key={place.name} {...place} />
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground">No templates match.</p>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className={cn(tickClass, "mt-0.5")}
          checked={search.without}
          onChange={() => show({ without: !search.without })}
        />
        Show the {countriesWithout.length} Countries and {regionsWithout.length}{" "}
        Regions we looked at that have no template, and why
      </label>
    </TimePage>
  );
}
