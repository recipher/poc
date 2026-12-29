/**
 * PROTOTYPE, throwaway (#1441). Variant C, "No page of its own": the Policies
 * list holds every place with a template, those with no Policy faint, and a
 * place's own address shows its template as the Policy it would be, a column
 * beside the Default's. One with a Policy has it in its Template tab.
 */
import { SearchInput } from "@poc/ui/components/search-input";
import { TabBar } from "@poc/ui/components/tab-bar";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";
import { Link } from "react-router";

import { shortDayText } from "../../lib/days";
import { atStart, inText, possessive } from "../../lib/place-names";
import { TemplateNotes } from "../policy-setup/template-notes";
import {
  countriesWithout,
  defaultSays,
  filtered,
  isFiltering,
  policyPath,
  type Read,
  type Row,
} from "./model";
import {
  Filter,
  GradeBadge,
  gradeOptions,
  Parts,
  PolicyAction,
  PolicyStub,
  usePrototype,
} from "./shared";

const scopes = [
  { value: "yes", label: "In use" },
  { value: "", label: "Everywhere" },
  { value: "no", label: "No Policy yet" },
];

function PlaceLink({
  row,
  current,
  under,
}: {
  row: Row;
  current: boolean;
  under?: boolean;
}) {
  const { to } = usePrototype();
  return (
    <Link
      to={to(policyPath(row))}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-muted/60",
        under && "pl-6.5",
        !row.policy && "text-muted-foreground",
        current && "bg-muted font-medium",
      )}
    >
      <span className="truncate">{row.name}</span>
      {row.policy ? (
        <span className="text-xs font-normal text-muted-foreground">
          {row.policy.workers}
        </span>
      ) : (
        <span
          className={cn(
            "shrink-0 rounded border border-dashed px-1 text-[11px] font-normal",
            row.template.grade === "workaround" &&
              "border-amber-400 text-amber-800 dark:text-amber-300",
          )}
        >
          {row.template.grade === "workaround"
            ? "Template, workaround"
            : "Template"}
        </span>
      )}
    </Link>
  );
}

function List({ code }: { code: string | undefined }) {
  const { params, groups, filters, set } = usePrototype();
  // Everywhere, unless it says so: `policy` is the scope here.
  const filtering = isFiltering(filters);
  const shown = filtered(groups, filters);
  const [all, setAll] = useState<string[]>([]);
  const missing = countriesWithout.filter(
    ({ name }) =>
      filters.q.trim() &&
      name.toLowerCase().includes(filters.q.trim().toLowerCase()),
  );
  return (
    <>
      <SearchInput
        label="Search Policies"
        placeholder="Country, state, province or account"
        value={filters.q}
        onSearch={(q) => set({ q })}
      />
      <div className="flex flex-wrap gap-1 text-xs">
        {scopes.map(({ value, label }) => {
          const current = (params.get("policy") ?? "") === value;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={current}
              onClick={() => set({ policy: value })}
              className={cn(
                "rounded-full border px-2.5 py-1",
                current && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
      <Filter
        label="Template’s grade"
        value={filters.grade}
        options={gradeOptions}
        onChange={(grade) => set({ grade })}
        className="w-full"
      />
      <ul className="flex flex-col md:max-h-[calc(100svh-20rem)] md:overflow-y-auto">
        <li className="flex items-center justify-between px-2.5 py-1.5 text-sm">
          Default <span className="text-xs text-muted-foreground">94</span>
        </li>
        {shown.map(({ country, regions }) => {
          const kept = regions.filter(
            (one) =>
              filtering ||
              one.policy ||
              one.code === code ||
              all.includes(country.code),
          );
          return (
            <li key={country.code}>
              <PlaceLink row={country} current={country.code === code} />
              {kept.map((one) => (
                <PlaceLink
                  key={one.code}
                  row={one}
                  current={one.code === code}
                  under
                />
              ))}
              {kept.length < regions.length && (
                <button
                  type="button"
                  onClick={() => setAll([...all, country.code])}
                  className="py-1 pl-6.5 text-xs text-muted-foreground underline underline-offset-2"
                >
                  {regions.length - kept.length} more with a template
                </button>
              )}
            </li>
          );
        })}
        {missing.map(({ name, why }) => (
          <li
            key={name}
            className="px-2.5 py-1.5 text-xs text-muted-foreground"
          >
            <span className="font-medium">{name}</span> has no template: {why}
          </li>
        ))}
      </ul>
    </>
  );
}

function Grid({ template }: { template: Read }) {
  const { row, types, own, above } = template;
  const [open, setOpen] = useState<string>();
  const cell = "border-b border-l px-3 py-2 align-top";
  const ownRows = [
    { what: "Leave year starts", base: "1 January" },
    { what: "Holidays", base: "Fixed" },
  ];
  return (
    <div className="isolate overflow-x-auto">
      <table className="w-full max-w-4xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-left">
            <th className="w-44 border-b" />
            <th className={cn(cell, "w-40 font-medium")}>Default</th>
            {above && (
              <th className={cn(cell, "w-48 font-medium")}>
                {above.row.name}
                <span className="block text-xs font-normal text-muted-foreground">
                  {above.row.policy ? "Policy" : "No Policy: its template"}
                </span>
              </th>
            )}
            <th className={cn(cell, "border-dashed bg-primary/5 font-medium")}>
              {row.name}
              <span className="block text-xs font-normal text-muted-foreground">
                As its template would set it: click a Type for all of it
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ownRows.map(({ what, base }) => {
            const its = own.find((one) => one.what === what)?.text;
            const theirs = above?.own.find((one) => one.what === what)?.text;
            return (
              <tr key={what}>
                <th
                  scope="row"
                  className="border-b py-2 pr-3 text-left font-medium"
                >
                  {what}
                </th>
                <td className={cell}>{base}</td>
                {above && (
                  <td className={cn(cell, theirs && "font-medium")}>
                    {theirs ?? base}
                  </td>
                )}
                <td
                  className={cn(
                    cell,
                    "bg-primary/5",
                    its ? "font-medium" : "text-muted-foreground/70",
                  )}
                >
                  {its ?? theirs ?? base}
                </td>
              </tr>
            );
          })}
          {types.map(({ key, name, summary, about, parts }) => {
            const base = defaultSays[key] ?? "–";
            const theirs = above?.types.find((one) => one.key === key)?.summary;
            const expanded = open === key;
            return (
              <Fragment key={key}>
                <tr>
                  <th
                    scope="row"
                    className="border-b py-2 pr-3 text-left align-top font-medium"
                  >
                    {name}
                  </th>
                  <td className={cell}>{base}</td>
                  {above && (
                    <td
                      className={cn(
                        cell,
                        theirs ? "font-medium" : "text-muted-foreground/70",
                      )}
                    >
                      {theirs ?? base}
                    </td>
                  )}
                  <td className={cn(cell, "bg-primary/5 p-0.5")}>
                    {summary ? (
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? undefined : key)}
                        className="block w-full rounded px-2.5 py-1.5 text-left font-medium hover:bg-muted"
                      >
                        {summary}
                      </button>
                    ) : (
                      <span className="block px-2.5 py-1.5 text-muted-foreground/70">
                        {theirs ?? base}
                      </span>
                    )}
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td
                      colSpan={above ? 4 : 3}
                      className="border-b bg-muted/40 p-3"
                    >
                      {about && <p className="mb-2">{about}</p>}
                      <Parts parts={parts} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Place({ template }: { template: Read }) {
  const { params, to } = usePrototype();
  const { row, adoptable } = template;
  const onTemplate = !row.policy || params.get("view") === "template";
  const path = policyPath(row);
  return (
    <div className="flex min-w-0 flex-col gap-4 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {row.policy ? row.name : `No Policy for ${inText(row.name)} yet`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {row.policy
              ? `${row.policy.workers} ${row.policy.workers === 1 ? "Worker" : "Workers"}.`
              : `This is its template: the least its law gives, as of ${shortDayText(adoptable.lawAsOf)}. It’s in force for nobody until you add the Policy.`}
          </p>
        </div>
        {!row.policy && <PolicyAction template={template} />}
      </header>
      {row.policy && (
        <TabBar
          label="This Policy"
          tabs={[
            { label: "Settings", href: to(path), current: !onTemplate },
            { label: "Changes", href: to(path), current: false },
            {
              label: "Template",
              href: to(path, { view: "template" }),
              current: onTemplate,
            },
          ]}
          renderLink={({ href, ...props }) => <Link to={href} {...props} />}
        />
      )}
      {onTemplate ? (
        <>
          <div className="flex items-center gap-2 text-sm">
            <GradeBadge grade={adoptable.grade} />
            {adoptable.grade === "workaround" && adoptable.cannotHold[0]}
          </div>
          {row.policy && (
            <p className="text-sm text-muted-foreground">
              {atStart(possessive(row.name))} template, whole. PROTOTYPE: what
              differs from this Policy, as the tab shows today, would be marked
              here.
            </p>
          )}
          <Grid template={template} />
          <div className="max-w-4xl">
            <TemplateNotes template={adoptable} comparing={!!row.policy} />
          </div>
        </>
      ) : (
        <PolicyStub name={row.name} />
      )}
    </div>
  );
}

export function VariantC({ template }: { template: Read | undefined }) {
  const { to } = usePrototype();
  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
      <nav
        aria-label="Policies list"
        className={cn(
          "flex flex-col gap-3 md:flex md:w-80 md:shrink-0 md:border-r md:py-6 md:pr-6",
          template && "hidden",
        )}
      >
        <List code={template?.row.code} />
      </nav>
      <section
        className={cn("min-w-0 flex-1 md:py-6", !template && "hidden md:block")}
      >
        {template ? (
          <>
            <Link
              to={to("/policies")}
              className="mb-3 block text-sm text-muted-foreground md:hidden"
            >
              ‹ All Policies
            </Link>
            <Place key={template.row.code} template={template} />
          </>
        ) : (
          <PolicyStub name="Default" />
        )}
      </section>
    </main>
  );
}
