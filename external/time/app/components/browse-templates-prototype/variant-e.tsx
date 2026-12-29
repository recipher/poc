/**
 * PROTOTYPE, throwaway (#1441). Variant E, "B's table, a Policy's page":
 * variant B's full-width table, each template on a page headed as a Policy's
 * is, and the ways in from Policies: the foot of its list, a place with no
 * Policy, a Policy's Template tab, and Add a Policy.
 */
import {
  ArrowRightIcon,
  ChevronLeftIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import { CountrySelect } from "@poc/ui/components/country-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { SearchInput } from "@poc/ui/components/search-input";
import { TabBar } from "@poc/ui/components/tab-bar";
import { isCountry } from "@poc/ui/lib/countries";
import { regionNoun, regionsOf } from "@poc/ui/lib/regions";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";

import { shortDayText } from "../../lib/days";
import { atStart, inText, possessive } from "../../lib/place-names";
import { policyPath, type Read, type Row, templatePath } from "./model";
import { PolicyAction, PolicyStub, usePrototype } from "./shared";
import { Table } from "./variant-b";
import { TemplatePage } from "./variant-d";

/** The filters, cleared: a way in from Policies starts afresh. */
const afresh = { q: "", grade: "", policy: "", open: "" };

function Back({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={href}
      className={cn(
        "flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <ChevronLeftIcon aria-hidden className="size-4" />
      {children}
    </Link>
  );
}

function AddPolicy() {
  const { groups, to } = usePrototype();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const row = groups
    .flatMap((group) => [group.country, ...group.regions])
    .find((one) => one.code === (region || country));
  const regions = isCountry(country) ? regionsOf(country) : [];
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <PlusIcon aria-hidden className="size-4" />
        Add a Policy
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a Policy</DialogTitle>
            <DialogDescription className="text-[13px]">
              PROTOTYPE: today’s dialog, without its Account. New here is the
              line about the template.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="e-country" className="text-sm font-medium">
              Country
            </label>
            <CountrySelect
              id="e-country"
              name="country"
              className="w-full"
              onValueChange={(chosen) => {
                setCountry(chosen);
                setRegion("");
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="e-region" className="text-sm font-medium">
              {regionNoun(isCountry(country) ? country : undefined)}
            </label>
            <Combobox
              key={country}
              id="e-region"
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
          {row && (
            <p className="text-[13px] text-muted-foreground">
              {row.policy
                ? "There’s a Policy there already. "
                : `Set it up from ${possessive(row.name)} template if you like. `}
              <Link
                className="text-foreground underline underline-offset-2"
                to={to(templatePath(row), afresh)}
              >
                Read {possessive(row.name)} template
              </Link>
            </p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!row}
              onClick={() => {
                setOpen(false);
                if (row) void navigate(to(policyPath(row)));
              }}
            >
              {row?.policy ? "Open" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PoliciesList({ code }: { code: string | undefined }) {
  const { groups, to } = usePrototype();
  const [query, setQuery] = useState("");
  const typed = query.trim().toLowerCase();
  const named = (row: Row) => row.name.toLowerCase().includes(typed);
  const shown = groups.flatMap(({ country, regions }) => {
    const under = regions.filter(
      (one) => one.policy && (named(one) || named(country)),
    );
    return country.policy && (named(country) || under.length > 0)
      ? [country, ...under]
      : under;
  });
  const link = (current: boolean) =>
    cn(
      "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-muted/60",
      current && "bg-muted font-medium",
    );
  return (
    <>
      <SearchInput
        label="Search Policies"
        placeholder="Country, state, province or account"
        value={query}
        onSearch={setQuery}
      />
      <ul className="flex flex-col md:max-h-[calc(100svh-16rem)] md:overflow-y-auto">
        <li>
          <Link to={to("/policies")} className={link(!code)}>
            Default
            <span className="text-xs font-normal text-muted-foreground">
              94
            </span>
          </Link>
        </li>
        {shown.map((row) => (
          <li key={row.code}>
            <Link
              to={to(policyPath(row))}
              aria-current={row.code === code ? "page" : undefined}
              className={cn(link(row.code === code), row.region && "pl-6.5")}
            >
              <span className="truncate">{row.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {row.policy!.workers}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <AddPolicy />
        <Button asChild variant="ghost" size="sm">
          <Link to={to("/policies/templates", afresh)}>
            Browse templates
            <ArrowRightIcon aria-hidden className="size-4" />
          </Link>
        </Button>
      </div>
    </>
  );
}

/** A Policy's page, or that there's none, as today but for its way in to the template. */
function Place({ template }: { template: Read }) {
  const { params, to } = usePrototype();
  const { row, adoptable } = template;
  const path = policyPath(row);
  const whole = to(templatePath(row), afresh);
  if (!row.policy)
    return (
      <div className="flex flex-col items-start gap-3">
        <h2 className="text-lg font-semibold">
          No Policy for {inText(row.name)} yet
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          A new Policy starts empty and changes nothing until it sets a Type or
          a Leave year. {atStart(possessive(row.name))} template has the least
          its law gives, as of {shortDayText(adoptable.lawAsOf)}.
        </p>
        <div className="flex flex-wrap gap-2">
          <PolicyAction template={template} />
          <Button asChild variant="outline" size="sm">
            <Link to={whole}>Read {possessive(row.name)} template</Link>
          </Button>
        </div>
      </div>
    );
  const onTemplate = params.get("view") === "template";
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header>
        <h2 className="text-lg font-semibold">{row.name}</h2>
        <p className="text-sm text-muted-foreground">
          {row.policy.workers === 1
            ? "1 Worker."
            : `${row.policy.workers} Workers.`}
        </p>
      </header>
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
      {onTemplate ? (
        <>
          <div className="flex max-w-4xl flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium">
                {atStart(possessive(row.name))} template
              </h3>
              <p className="text-sm text-muted-foreground">
                The least its law gives, as of {shortDayText(adoptable.lawAsOf)}
                . Only what differs shows.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to={whole}>Read the whole template</Link>
            </Button>
          </div>
          <div className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            PROTOTYPE: how the Policy differs from its template, as today.
          </div>
        </>
      ) : (
        <PolicyStub name={row.name} />
      )}
    </div>
  );
}

export function VariantE({
  template,
  onTemplates,
}: {
  template: Read | undefined;
  onTemplates: boolean;
}) {
  const { to } = usePrototype();
  if (onTemplates && !template) return <Table />;
  if (onTemplates && template)
    return (
      <main className="flex flex-col gap-3 p-6">
        <Back href={to("/policies/templates")}>Templates</Back>
        <TemplatePage
          key={template.row.code}
          template={template}
          sourcesBeside
        />
      </main>
    );
  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
      <nav
        aria-label="Policies list"
        className={cn(
          "flex flex-col gap-3 md:flex md:w-80 md:shrink-0 md:border-r md:py-6 md:pr-6",
          template && "hidden",
        )}
      >
        <PoliciesList code={template?.row.code} />
      </nav>
      <section
        className={cn("min-w-0 flex-1 md:py-6", !template && "hidden md:block")}
      >
        {template ? (
          <>
            <Back href={to("/policies")} className="mb-3 md:hidden">
              All Policies
            </Back>
            <Place key={template.row.code} template={template} />
          </>
        ) : (
          <PolicyStub name="Default" />
        )}
      </section>
    </main>
  );
}
