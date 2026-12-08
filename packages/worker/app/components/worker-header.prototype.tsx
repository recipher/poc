/* eslint-disable react-refresh/only-export-components -- PROTOTYPE */
// PROTOTYPE: throwaway. Question: "What should a Worker's header look like
// if it carries the Worker's details, so they show on every tab, and the
// Details tab goes?" Variants of the header on the existing `/workers/:id`
// route, switched by `?variant=` (A is today's page, for comparison).
import {
  BuildingOffice2Icon,
  CalendarIcon,
  ChevronDownIcon,
  EnvelopeIcon,
  MapPinIcon,
} from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { Flag } from "@poc/ui/components/flag";
import type { PrototypeVariant } from "@poc/ui/components/prototype-switcher";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";
import { countryName } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";
import { useLocation } from "react-router";

import type { WorkerWithAccount } from "../data/workers.server";
import { WorkerAccount } from "./worker-account";

export const workerHeaderVariants: PrototypeVariant[] = [
  { key: "A", name: "Today: Details tab" },
  { key: "B", name: "Meta strip" },
  { key: "C", name: "Field panel" },
  { key: "D", name: "Profile sidebar" },
  { key: "E", name: "Summary + disclosure" },
];

/** The variant in the address, `A` without one. */
export function useWorkerHeaderVariant() {
  const variant = new URLSearchParams(useLocation().search).get("variant");
  return workerHeaderVariants.some((v) => v.key === variant) ? variant! : "A";
}

interface HeaderProps {
  worker: WorkerWithAccount;
  /** Edit and Archive, or Restore. */
  actions: ReactNode;
  /** The tab bar, then the current tab. */
  children: ReactNode;
}

function Title({ worker }: { worker: WorkerWithAccount }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-xl font-semibold">{worker.name}</h2>
      {worker.archived && <ArchivedBadge />}
    </div>
  );
}

function Email({ email }: { email: string }) {
  return (
    <a href={`mailto:${email}`} className="underline">
      {email}
    </a>
  );
}

/** A: today's header, details on their own tab. */
function VariantA({ worker, actions, children }: HeaderProps) {
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Title worker={worker} />
          <p className="text-sm text-muted-foreground">{worker.role}</p>
        </div>
        {actions}
      </header>
      {children}
    </>
  );
}

/**
 * B: one wrapping line of facts under the title, each with an icon, like a
 * repository's or a profile's header. Densest; the labels go.
 */
function VariantB({ worker, actions, children }: HeaderProps) {
  const item = "inline-flex items-center gap-1.5";
  const icon = "size-4 shrink-0 text-muted-foreground";
  return (
    <>
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Title worker={worker} />
            <p className="text-sm text-muted-foreground">{worker.role}</p>
          </div>
          {actions}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <WorkerStatusBadge status={worker.status} />
          <span className={item}>
            <BuildingOffice2Icon aria-hidden className={icon} />
            <span className="sr-only">Account</span>
            <WorkerAccount
              accountId={worker.accountId}
              account={worker.account}
            />
          </span>
          <span className={item}>
            <MapPinIcon aria-hidden className={icon} />
            <span className="sr-only">Location</span>
            {worker.location},
            <Flag
              country={worker.country}
              decorative
              className="h-3.5 w-auto shrink-0"
            />
            {countryName(worker.country)}
          </span>
          <span className={item}>
            <EnvelopeIcon aria-hidden className={icon} />
            <span className="sr-only">Email</span>
            <Email email={worker.email} />
          </span>
          <span className={item}>
            <CalendarIcon aria-hidden className={icon} />
            Started {formatDate(worker.startDate)}
          </span>
        </div>
      </header>
      {children}
    </>
  );
}

/**
 * C: the header is a panel: title and actions on top, then every field as
 * a labelled cell in a grid, label above value. Scannable, takes height.
 */
function VariantC({ worker, actions, children }: HeaderProps) {
  const fields: [string, ReactNode][] = [
    ["Role", worker.role],
    ["Status", <WorkerStatusBadge key="s" status={worker.status} />],
    [
      "Account",
      <WorkerAccount
        key="a"
        accountId={worker.accountId}
        account={worker.account}
      />,
    ],
    ["Location", worker.location],
    ["Country", <CountryWithFlag key="c" country={worker.country} />],
    ["Email", <Email key="e" email={worker.email} />],
    ["Started", formatDate(worker.startDate)],
  ];
  return (
    <>
      <header className="rounded-lg border bg-muted/30">
        <div className="flex items-center justify-between gap-4 border-b px-4 py-3">
          <Title worker={worker} />
          {actions}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 p-4 text-sm lg:grid-cols-4">
          {fields.map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {label}
              </dt>
              <dd className="min-w-0 truncate">{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      {children}
    </>
  );
}

/**
 * D: the "header" turns sideways: a profile column on the left with the
 * identity, actions and every field stacked, sticky; the tabs and their
 * page take the rest. Stacks on narrow screens.
 */
function VariantD({ worker, actions, children }: HeaderProps) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:w-64 lg:shrink-0 lg:border-r lg:pr-6">
        <div className="flex flex-col gap-1">
          <Title worker={worker} />
          <p className="text-sm text-muted-foreground">{worker.role}</p>
          <div className="mt-1">
            <WorkerStatusBadge status={worker.status} />
          </div>
        </div>
        {actions}
        <dl className="flex flex-col gap-3 text-sm">
          <Stacked label="Account">
            <WorkerAccount
              accountId={worker.accountId}
              account={worker.account}
            />
          </Stacked>
          <Stacked label="Location">{worker.location}</Stacked>
          <Stacked label="Country">
            <CountryWithFlag country={worker.country} />
          </Stacked>
          <Stacked label="Email">
            <span className="break-all">
              <Email email={worker.email} />
            </span>
          </Stacked>
          <Stacked label="Started">{formatDate(worker.startDate)}</Stacked>
        </dl>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
    </div>
  );
}

function Stacked({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * E: the header shows only what you need at a glance (status, Account) and
 * a "Details" toggle that opens the full list in place. It stays open (or
 * shut) as you move between tabs, as the layout keeps it.
 */
function VariantE({ worker, actions, children }: HeaderProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Title worker={worker} />
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{worker.role}</span>
              <span aria-hidden>·</span>
              <WorkerStatusBadge status={worker.status} />
              <span aria-hidden>·</span>
              <span className="text-foreground">
                <WorkerAccount
                  accountId={worker.accountId}
                  account={worker.account}
                />
              </span>
            </div>
          </div>
          {actions}
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-1 self-start text-sm text-muted-foreground hover:text-foreground"
        >
          {open ? "Hide details" : "Show details"}
          <ChevronDownIcon
            aria-hidden
            className={cn("size-4 transition-transform", open && "rotate-180")}
          />
        </button>
        {open && (
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 rounded-md bg-muted/40 p-3 text-sm">
            <dt className="text-muted-foreground">Location</dt>
            <dd>{worker.location}</dd>
            <dt className="text-muted-foreground">Country</dt>
            <dd>
              <CountryWithFlag country={worker.country} />
            </dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd>
              <Email email={worker.email} />
            </dd>
            <dt className="text-muted-foreground">Started</dt>
            <dd>{formatDate(worker.startDate)}</dd>
          </dl>
        )}
      </header>
      {children}
    </>
  );
}

export function WorkerHeaderPrototype({
  variant,
  ...props
}: HeaderProps & { variant: string }) {
  switch (variant) {
    case "B":
      return <VariantB {...props} />;
    case "C":
      return <VariantC {...props} />;
    case "D":
      return <VariantD {...props} />;
    case "E":
      return <VariantE {...props} />;
    default:
      return <VariantA {...props} />;
  }
}
