/**
 * PROTOTYPE, throwaway (#1441). Variant B, "A reference table": a page of its
 * own across the full width, comparing what every Country gives, a Type a
 * column. A template opens on a page of its own: a table of Types, a Region's
 * beside its Country's, with the facts and sources in a rail.
 */
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from "@heroicons/react/16/solid";
import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";
import { Link } from "react-router";

import {
  gradeTexts,
  templateTypeKeys,
  templateTypes,
} from "../../lib/country-templates/template";
import { shortDayText } from "../../lib/days";
import { allowanceText } from "../../lib/policies";
import {
  countriesWithout,
  filtered,
  isFiltering,
  policyPath,
  type Read,
  type Row,
  statesWithout,
  templatePath,
} from "./model";
import {
  Bullets,
  Filter,
  GradeBadge,
  gradeOptions,
  Parts,
  PolicyAction,
  policyOptions,
  Sources,
  usePrototype,
} from "./shared";

/** A figure short enough for a column. */
const short = (text: string) =>
  text
    .replace(/ (a year|an Arrival|an Occasion)/, "")
    .replace(/, then by Step/, " +")
    .replace(/ for two or more children/, " for twins")
    .replace("Per Occasion, by Case", "By Case")
    .replace("No fixed amount, per Occasion", "No fixed amount")
    .replace(/^Doesn’t count.*/, "Not counted")
    .replace("calendar days", "cal. days");

const td = "border-b px-3 py-2 align-top";

function TableRow({ row, faint }: { row: Row; faint?: boolean }) {
  const { to } = usePrototype();
  return (
    <>
      {templateTypeKeys.map((key) => {
        const entry = row.template.setup.entries[key];
        return (
          <td
            key={key}
            className={cn(td, "text-[13px]", faint && "opacity-50")}
          >
            {entry === "none" ? (
              <span className="text-muted-foreground/60">
                {row.region ? "As Country" : "–"}
              </span>
            ) : (
              short(allowanceText(entry))
            )}
          </td>
        );
      })}
      <td className={cn(td, faint && "opacity-50")}>
        <GradeBadge grade={row.template.grade} />
      </td>
      <td className={cn(td, "text-[13px]")}>
        {row.policy ? (
          <Link className="underline" to={to(policyPath(row))}>
            Open
          </Link>
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </td>
    </>
  );
}

export function Table() {
  const { params, groups, filters, set, to } = usePrototype();
  // In the address, so coming back to the table finds it as it was.
  const open = params.get("open")?.split(",") ?? [];
  const setOpen = (codes: string[]) => set({ open: codes.join(",") });
  const [without, setWithout] = useState(false);
  const filtering = isFiltering(filters);
  const shown = filtered(groups, filters);
  const all = groups.flatMap(({ country, regions }) => [country, ...regions]);
  const count = (is: (row: Row) => boolean) => all.filter(is).length;
  return (
    <main className="flex flex-col gap-4 p-6 pb-20">
      <Link
        to={to("/policies")}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> Policies
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Templates</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            The least the law gives in {groups.length} Countries and{" "}
            {all.length - groups.length} of their Regions, as of{" "}
            {shortDayText("2027-01-01")}. {count((row) => !!row.policy)} have a
            Policy, and {count((row) => row.template.grade === "workaround")}{" "}
            need a workaround. Nobody has reviewed them legally.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SearchInput
            label="Search templates"
            placeholder="Country or Region"
            value={filters.q}
            onSearch={(q) => set({ q })}
            className="w-56"
          />
          <Filter
            label="Grade"
            value={filters.grade}
            options={gradeOptions}
            onChange={(grade) => set({ grade })}
            className="w-36"
          />
          <Filter
            label="Policy"
            value={filters.policy}
            options={policyOptions}
            onChange={(policy) => set({ policy })}
            className="w-36"
          />
        </div>
      </header>
      <div className="isolate overflow-x-auto">
        <table className="w-full min-w-5xl border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="sticky left-0 z-10 min-w-52 border-b bg-background px-3 py-2 font-medium">
                Country or Region
              </th>
              {templateTypeKeys.map((key) => (
                <th key={key} className="border-b px-3 py-2 font-medium">
                  {templateTypes[key].name.replace(" leave", "")}
                </th>
              ))}
              <th className="border-b px-3 py-2 font-medium">Grade</th>
              <th className="border-b px-3 py-2 font-medium">Policy</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ country, regions, own }) => {
              const expanded = filtering || open.includes(country.code);
              return (
                <Fragment key={country.code}>
                  <tr className="group hover:bg-muted/40">
                    <th
                      scope="row"
                      className={cn(
                        td,
                        "sticky left-0 z-10 bg-background text-left font-medium",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Flag
                          country={country.country}
                          decorative
                          className="h-3.5 w-auto shrink-0"
                        />
                        <Link
                          to={to(templatePath(country))}
                          className="hover:underline"
                        >
                          {country.name}
                        </Link>
                      </span>
                      {regions.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          className="mt-0.5 flex items-center text-xs font-normal text-muted-foreground hover:text-foreground"
                          onClick={() =>
                            setOpen(
                              open.includes(country.code)
                                ? open.filter((one) => one !== country.code)
                                : [...open, country.code],
                            )
                          }
                        >
                          {expanded ? (
                            <ChevronDownIcon className="size-4" />
                          ) : (
                            <ChevronRightIcon className="size-4" />
                          )}
                          {regions.length} with law of their own
                        </button>
                      )}
                    </th>
                    <TableRow row={country} faint={!own} />
                  </tr>
                  {expanded &&
                    regions.map((one) => (
                      <tr key={one.code} className="hover:bg-muted/40">
                        <th
                          scope="row"
                          className={cn(
                            td,
                            "sticky left-0 z-10 bg-background pl-10 text-left font-normal",
                          )}
                        >
                          <Link
                            to={to(templatePath(one))}
                            className="hover:underline"
                          >
                            {one.name}
                          </Link>
                        </th>
                        <TableRow row={one} />
                      </tr>
                    ))}
                </Fragment>
              );
            })}
            {without &&
              !filtering &&
              [...countriesWithout, ...statesWithout].map(({ name, why }) => (
                <tr key={name} className="text-muted-foreground">
                  <th scope="row" className={cn(td, "text-left font-normal")}>
                    {name}
                  </th>
                  <td colSpan={8} className={cn(td, "text-[13px]")}>
                    No template. {why}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground">No templates match.</p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={without}
          onChange={() => setWithout(!without)}
        />
        Show the {countriesWithout.length} Countries and {statesWithout.length}{" "}
        US states we looked at that have none, and why
      </label>
    </main>
  );
}

function Page({ template }: { template: Read }) {
  const { to } = usePrototype();
  const { row, adoptable, types, own, above, noun } = template;
  const [open, setOpen] = useState<string[]>([]);
  return (
    <main className="flex flex-col gap-5 p-6 pb-20">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap gap-1.5 text-sm text-muted-foreground"
      >
        <Link className="hover:underline" to={to("/policies/templates")}>
          Templates
        </Link>
        {above && (
          <>
            /
            <Link className="hover:underline" to={to(templatePath(above.row))}>
              {above.row.name}
            </Link>
          </>
        )}
        / <span className="text-foreground">{row.name}</span>
      </nav>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-7">
          <header className="flex items-center gap-3">
            <Flag
              country={row.country}
              decorative
              className="h-6 w-auto shrink-0"
            />
            <h2 className="text-xl font-semibold">{row.name}</h2>
          </header>
          <section>
            {above && (
              <p className="mb-2 text-sm text-muted-foreground">
                What {row.name} sets of a Type replaces all its Country says of
                it. What it doesn’t set stays as the Country has it.
              </p>
            )}
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left">
                  <th className="w-40 border-b py-2 pr-3">
                    <span className="sr-only">Type</span>
                  </th>
                  {above && (
                    <th className="w-44 border-b border-l px-3 py-2 font-medium">
                      {above.row.name}
                    </th>
                  )}
                  <th className="border-b border-l bg-primary/5 px-3 py-2 font-medium">
                    {row.name}
                  </th>
                </tr>
              </thead>
              <tbody>
                {own.map(({ what, text }) => (
                  <tr key={what}>
                    <th
                      scope="row"
                      className="border-b py-2 pr-3 text-left font-medium"
                    >
                      {what}
                    </th>
                    <td className="border-b border-l bg-primary/5 px-3 py-2">
                      {text}
                    </td>
                  </tr>
                ))}
                {types.map(({ key, name, summary, about, parts }) => {
                  const theirs = above?.types.find((one) => one.key === key);
                  const expanded = open.includes(key);
                  return (
                    <tr key={key}>
                      <th
                        scope="row"
                        className="border-b py-2 pr-3 text-left align-top font-medium"
                      >
                        {name}
                      </th>
                      {above && (
                        <td
                          className={cn(
                            "border-b border-l px-3 py-2 align-top",
                            summary && "text-muted-foreground/70 line-through",
                          )}
                        >
                          {theirs?.summary ?? "–"}
                        </td>
                      )}
                      <td className="border-b border-l bg-primary/5 px-3 py-2 align-top">
                        {summary ? (
                          <>
                            <span className="font-medium">{summary}</span>
                            {about && (
                              <p className="mt-1 text-[13px]">{about}</p>
                            )}
                            <button
                              type="button"
                              aria-expanded={expanded}
                              className="mt-1 text-xs text-muted-foreground underline underline-offset-2"
                              onClick={() =>
                                setOpen(
                                  expanded
                                    ? open.filter((one) => one !== key)
                                    : [...open, key],
                                )
                              }
                            >
                              {expanded ? "Fewer" : "All"} settings
                            </button>
                            {expanded && (
                              <Parts parts={parts} className="mt-2" />
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">
                            {above
                              ? `As its Country: the ${noun.toLowerCase()}’s law adds nothing`
                              : "Not set: the law gives none"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
          <div className="grid gap-7 xl:grid-cols-2">
            {adoptable.cannotHold.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">
                  What the Policy can’t hold
                </h3>
                <Bullets items={adoptable.cannotHold} />
              </section>
            )}
            {adoptable.forEachWorker.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">
                  What to do for each Worker
                </h3>
                <Bullets items={adoptable.forEachWorker} />
              </section>
            )}
          </div>
        </div>
        <aside className="contents gap-5 lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100svh-6rem)] lg:flex-col lg:self-start lg:overflow-y-auto">
          <div className="order-first flex flex-col gap-3 rounded-md border p-4 text-[13px] lg:order-none">
            <PolicyAction template={template} />
            <div>
              <GradeBadge grade={adoptable.grade} />
              <p className="mt-1">{gradeTexts[adoptable.grade]}</p>
              {adoptable.grade === "workaround" && (
                <p className="mt-1 text-amber-700 dark:text-amber-400">
                  {adoptable.cannotHold[0]}
                </p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-1 border-t pt-3">
              <dt className="text-muted-foreground">Law as of</dt>
              <dd>{shortDayText(adoptable.lawAsOf)}</dd>
              <dt className="text-muted-foreground">Version</dt>
              <dd>{adoptable.version}, the only one</dd>
              <dt className="text-muted-foreground">Legal review</dt>
              <dd className="font-medium text-amber-700 dark:text-amber-400">
                None
              </dd>
            </dl>
          </div>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">
              {adoptable.sources.length} sources
            </h3>
            <Sources sources={adoptable.sources} />
          </section>
        </aside>
      </div>
    </main>
  );
}

export function VariantB({ template }: { template: Read | undefined }) {
  return template ? (
    <Page key={template.row.code} template={template} />
  ) : (
    <Table />
  );
}
