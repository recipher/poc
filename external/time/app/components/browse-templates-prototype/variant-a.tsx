/**
 * PROTOTYPE, throwaway (#1441). Variant A, "Beside the list": the Policies
 * list's side panel turns between Policies and Templates, and a template
 * reads down the page as a document, a Type at a time, its sentence first.
 */
import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";

import { shortDayText } from "../../lib/days";
import { inText, possessive } from "../../lib/place-names";
import { AmberNote } from "../policy-dialogs/dialog-parts";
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
  PolicyStub,
  Sources,
  usePrototype,
} from "./shared";

function ListLink({
  row,
  href,
  current,
  under = false,
  faint = false,
  children,
}: {
  row: Row;
  href: string;
  current: boolean;
  under?: boolean;
  faint?: boolean;
  children?: ReactNode;
}) {
  return (
    <Link
      to={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-muted/60",
        under && "pl-9",
        current && "bg-muted font-medium",
        faint && "text-muted-foreground",
      )}
    >
      <span className="truncate">{row.name}</span>
      {children}
    </Link>
  );
}

const Marks = ({ row }: { row: Row }) => (
  <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-muted-foreground">
    {row.template.grade === "workaround" && (
      <span className="rounded bg-amber-100 px-1 font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        Workaround
      </span>
    )}
    {row.policy && <span>Policy</span>}
  </span>
);

function TemplatesList({ code }: { code: string | undefined }) {
  const { groups, filters, set, to } = usePrototype();
  const [open, setOpen] = useState<string[]>([]);
  const shown = filtered(groups, filters);
  const filtering = isFiltering(filters);
  const count = shown.reduce(
    (sum, { own, regions }) => sum + Number(own) + regions.length,
    0,
  );
  return (
    <>
      <SearchInput
        label="Search templates"
        placeholder="Country, state or province"
        value={filters.q}
        onSearch={(q) => set({ q })}
      />
      <div className="flex gap-2">
        <Filter
          label="Grade"
          value={filters.grade}
          options={gradeOptions}
          onChange={(grade) => set({ grade })}
          className="flex-1"
        />
        <Filter
          label="Policy"
          value={filters.policy}
          options={policyOptions}
          onChange={(policy) => set({ policy })}
          className="flex-1"
        />
      </div>
      <p className="px-2.5 text-xs text-muted-foreground">
        {count} {count === 1 ? "template" : "templates"}
      </p>
      <ul className="flex flex-col md:max-h-[calc(100svh-21rem)] md:overflow-y-auto">
        {shown.map(({ country, regions, own }) => {
          const expanded =
            filtering ||
            open.includes(country.code) ||
            regions.some((one) => one.code === code);
          return (
            <li key={country.code}>
              <div className="flex items-center">
                {regions.length > 0 ? (
                  <button
                    type="button"
                    aria-label={`${country.name}: ${regions.length} Regions`}
                    aria-expanded={expanded}
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted"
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
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}
                <ListLink
                  row={country}
                  href={to(templatePath(country))}
                  current={country.code === code}
                  faint={!own}
                >
                  <Marks row={country} />
                </ListLink>
              </div>
              {expanded && regions.length > 0 && (
                <ul>
                  {regions.map((one) => (
                    <li key={one.code} className="flex">
                      <ListLink
                        row={one}
                        href={to(templatePath(one))}
                        current={one.code === code}
                        under
                      >
                        <Marks row={one} />
                      </ListLink>
                    </li>
                  ))}
                  {country.code === "US" && !filtering && (
                    <li className="py-1 pr-2 pl-9 text-xs text-muted-foreground">
                      {statesWithout.length} states add nothing to it, so have
                      none
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {!filtering && (
        <details className="px-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer">
            {countriesWithout.length} Countries looked at have none
          </summary>
          <ul className="mt-1 flex flex-col gap-1">
            {countriesWithout.map(({ name, why }) => (
              <li key={name}>
                <span className="font-medium">{name}</span>: {why}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="border-b pb-1 text-base font-semibold">{children}</h3>
);

function TemplateDocument({ template }: { template: Read }) {
  const { to } = usePrototype();
  const { row, adoptable, types, own, above, noun } = template;
  const set = types.filter(({ summary }) => summary);
  const left = types.filter(({ summary }) => !summary);
  const [first, ...rest] = adoptable.cannotHold;
  const workaround = adoptable.grade === "workaround";
  return (
    <article className="flex max-w-2xl flex-col gap-7 pb-16">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {row.name}
              <span className="font-normal text-muted-foreground">
                {" "}
                template
              </span>
            </h2>
            <p className="text-sm text-muted-foreground">
              {above ? (
                <>
                  What the {noun.toLowerCase()}’s law adds to{" "}
                  <Link className="underline" to={to(templatePath(above.row))}>
                    {possessive(above.row.name)} template
                  </Link>
                </>
              ) : (
                "The least its law gives"
              )}
              , as of {shortDayText(adoptable.lawAsOf)}. Version{" "}
              {adoptable.version}.
            </p>
          </div>
          <PolicyAction template={template} />
        </div>
        <AmberNote>
          Nobody has reviewed this legally. It’s our own reading of the sources
          below, and leaves out collective agreements and pay.
        </AmberNote>
        <div className="flex items-start gap-2 text-sm">
          <GradeBadge grade={adoptable.grade} className="mt-0.5" />
          <p>
            {workaround
              ? first
              : "It holds the law’s main rules for a full-time Worker."}
          </p>
        </div>
      </header>

      <section className="flex flex-col gap-4">
        <Heading>What it sets</Heading>
        {above && (
          <p className="text-sm text-muted-foreground">
            What it says of a Type replaces all that the layers above say of it.
          </p>
        )}
        {own.length > 0 && (
          <p className="text-sm">
            {own.map(({ what, text }) => (
              <span key={what} className="mr-5">
                <span className="text-muted-foreground">{what}: </span>
                {text}
              </span>
            ))}
          </p>
        )}
        {set.map(({ key, name, summary, about, parts }) => (
          <div key={key} className="flex flex-col gap-1">
            <h4 className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-semibold">{name}</span>
              <span className="font-medium tabular-nums">{summary}</span>
            </h4>
            {about && <p className="text-sm">{about}</p>}
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">
                All {parts.length} settings
              </summary>
              <Parts
                parts={parts}
                className="mt-2 rounded-md bg-muted/50 p-3"
              />
            </details>
          </div>
        ))}
        {left.length > 0 && (
          <div className="rounded-md bg-muted/50 p-3 text-sm">
            <p className="font-medium">
              {above
                ? "Left to the layers above, as its law adds nothing"
                : "Not set, as its law gives none"}
            </p>
            <ul className="mt-1 text-muted-foreground">
              {left.map(({ key, name }) => (
                <li key={key}>
                  {name}
                  {above &&
                    `: ${above.types.find((one) => one.key === key)?.summary ?? "not set there either"}`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {adoptable.forEachWorker.length > 0 && (
        <section className="flex flex-col gap-3">
          <Heading>What to do for each Worker</Heading>
          <Bullets items={adoptable.forEachWorker} />
        </section>
      )}
      {(workaround ? rest : adoptable.cannotHold).length > 0 && (
        <section className="flex flex-col gap-3">
          <Heading>
            What {workaround ? "else " : ""}the Policy can’t hold
          </Heading>
          <Bullets items={workaround ? rest : adoptable.cannotHold} />
        </section>
      )}
      <section className="flex flex-col gap-3">
        <Heading>Sources</Heading>
        <Sources sources={adoptable.sources} />
      </section>
    </article>
  );
}

export function VariantA({
  template,
  onTemplates,
  page: Page = TemplateDocument,
}: {
  /** The template or Policy the address is of. */
  template: Read | undefined;
  /** Whether the address is a template's, not a Policy's. */
  onTemplates: boolean;
  /** What draws a template’s page: variant D’s has its own. */
  page?: (props: { template: Read }) => ReactNode;
}) {
  const { groups, to } = usePrototype();
  const policies = groups.flatMap(({ country, regions }) =>
    [country, ...regions].filter(({ policy }) => policy),
  );
  const total = groups.reduce(
    (sum, { regions }) => sum + 1 + regions.length,
    0,
  );
  const code = template?.row.code;
  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
      <nav
        aria-label={onTemplates ? "Templates list" : "Policies list"}
        className={cn(
          "flex flex-col gap-3 md:flex md:w-80 md:shrink-0 md:border-r md:py-6 md:pr-6",
          template && "hidden",
        )}
      >
        <div className="grid grid-cols-2 rounded-md bg-muted p-0.5 text-center text-sm">
          {[
            ["Policies", policies.length + 1, "/policies", !onTemplates],
            ["Templates", total, "/policies/templates", onTemplates],
          ].map(([label, count, path, current]) => (
            <Link
              key={String(label)}
              to={to(String(path), { q: "", grade: "", policy: "" })}
              aria-current={current ? "page" : undefined}
              className={cn(
                "rounded px-2 py-1",
                current
                  ? "bg-background font-medium shadow-xs"
                  : "text-muted-foreground",
              )}
            >
              {label}{" "}
              <span className="text-xs text-muted-foreground">{count}</span>
            </Link>
          ))}
        </div>
        {onTemplates ? (
          <TemplatesList code={code} />
        ) : (
          <ul className="flex flex-col md:max-h-[calc(100svh-15rem)] md:overflow-y-auto">
            {policies.map((row) => (
              <li key={row.code} className="flex">
                <ListLink
                  row={row}
                  href={to(policyPath(row))}
                  current={row.code === code}
                  under={row.region !== null}
                >
                  <span className="text-xs font-normal text-muted-foreground">
                    {row.policy!.workers}
                  </span>
                </ListLink>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <section
        className={cn("min-w-0 flex-1 md:py-6", !template && "hidden md:block")}
      >
        {template && (
          <Link
            to={to(onTemplates ? "/policies/templates" : "/policies")}
            className="mb-3 block text-sm text-muted-foreground md:hidden"
          >
            ‹ All {onTemplates ? "templates" : "Policies"}
          </Link>
        )}
        {!template ? (
          <p className="max-w-md text-sm text-muted-foreground">
            {onTemplates
              ? "A template is the Policy we suggest for a Country or Region, from the least its law gives. Reading one changes nothing: choose one from the list."
              : "PROTOTYPE: the Default Policy opens here, as today."}
          </p>
        ) : onTemplates ? (
          <Page key={code} template={template} />
        ) : (
          <PolicyStub name={inText(template.row.name)} />
        )}
      </section>
    </main>
  );
}
