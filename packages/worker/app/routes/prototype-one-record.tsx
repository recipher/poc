// PROTOTYPE (wayfinder #318), throwaway: lives only on prototype/318-one-record.
//
// Three variants of the Worker App when its User sees only one Worker,
// switchable with ?variant=A|B|C, each seen by a kind of User with
// ?as=worker|owner|owner-none|nobody. Real data: the Worker in the address
// stands in for "the one Worker". Try an Archived one's id too.
import {
  ArchiveBoxIcon,
  ArrowUturnLeftIcon,
  PencilIcon,
  PlusIcon,
} from "@heroicons/react/16/solid";
import { NoSymbolIcon, UsersIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Flag } from "@poc/ui/components/flag";
import { PrototypeSwitcher } from "@poc/ui/components/prototype-switcher";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { formatDate } from "@poc/ui/lib/date";
import { isCountry } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { data, Link, Outlet, useLocation, useSearchParams } from "react-router";

import { WorkerAccount } from "../components/worker-account";
import {
  workerDataContext,
  type WorkerWithAccount,
} from "../data/workers.server";

import type { Route } from "./+types/prototype-one-record";

const variants = [
  { key: "A", label: "Just the record" },
  { key: "B", label: "App heading, record card" },
  { key: "C", label: "Profile split" },
];
const viewers = [
  { key: "worker", label: "the Worker themselves" },
  { key: "owner", label: "Account Owner, one Worker" },
  { key: "owner-none", label: "Account Owner, no Workers" },
  { key: "nobody", label: "sees no Worker" },
];

export async function loader({ params, context }: Route.LoaderArgs) {
  const worker = await context.get(workerDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  return { worker };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

type Viewer = "worker" | "owner";

export default function PrototypeOneRecord({
  loaderData,
}: Route.ComponentProps) {
  const { worker } = loaderData;
  const [params, setParams] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const as = params.get("as") ?? "worker";

  const switcher = (
    <PrototypeSwitcher
      controls={[
        { param: "variant", options: variants, current: variant },
        { param: "as", options: viewers, current: as },
      ]}
      onChange={(param, key) =>
        setParams(
          (p) => {
            p.set(param, key);
            return p;
          },
          { replace: true, preventScrollReset: true },
        )
      }
    />
  );

  let page;
  if (as === "nobody") page = <SeesNone />;
  else if (as === "owner-none") page = <OwnsNoWorkers variant={variant} />;
  else {
    const viewer = as as Viewer;
    page =
      variant === "B" ? (
        <VariantB worker={worker} viewer={viewer} />
      ) : variant === "C" ? (
        <VariantC worker={worker} viewer={viewer} />
      ) : (
        <VariantA worker={worker} viewer={viewer} />
      );
  }

  return (
    <>
      {page}
      {switcher}
    </>
  );
}

// ---------------------------------------------------------------------------
// Pieces each variant arranges its own way.

/** The tabs, at the prototype's address, keeping ?variant and ?as. */
function Tabs({ worker }: { worker: WorkerWithAccount }) {
  const { pathname, search } = useLocation();
  const path = pathname.replace(/\/+$/, "");
  const base = `/prototype/one-record/${worker.id}`;
  return (
    <TabBar
      label="Worker"
      tabs={[
        { label: "Notes", path: "" },
        { label: "Changes", path: "/changes" },
      ].map((tab) => ({
        label: tab.label,
        href: `${base}${tab.path}${search}`,
        current: path === `${base}${tab.path}`,
      }))}
      renderLink={({ href, ...props }) => <Link to={href} {...props} />}
    />
  );
}

/**
 * What the viewer may do: the Worker only edits (not email, Account or
 * Archived state); an Account Owner also archives and restores.
 */
function Actions({
  worker,
  viewer,
  stacked,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
  stacked?: boolean;
}) {
  const edit = (
    <Button variant="outline" size="sm" asChild>
      <Link to={`/workers/${worker.id}/edit`}>
        <PencilIcon aria-hidden className="size-4" />
        Edit
      </Link>
    </Button>
  );
  if (viewer === "worker") return worker.archived ? null : edit;
  return (
    <div className={cn("flex gap-2", stacked && "flex-col")}>
      {worker.archived ? (
        <Button variant="outline" size="sm" type="button">
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
          Restore
        </Button>
      ) : (
        <>
          {edit}
          <Button variant="outline" size="sm" type="button">
            <ArchiveBoxIcon aria-hidden className="size-4" />
            Archive
          </Button>
        </>
      )}
    </div>
  );
}

/**
 * The Worker's Account: linked for an Account Owner, who sees it in
 * Account; only its name for the Worker, who doesn't.
 */
function AccountName({
  worker,
  viewer,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
}) {
  if (viewer === "owner")
    return (
      <WorkerAccount accountId={worker.accountId} account={worker.account} />
    );
  if (!worker.accountId) return <>None</>;
  const account = worker.account;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {account && isCountry(account.country) && (
        <Flag
          country={account.country}
          decorative
          className="h-4 w-auto shrink-0"
        />
      )}
      {account?.name ?? "Unknown account"}
    </span>
  );
}

function details(worker: WorkerWithAccount) {
  return [
    { label: "Location", value: worker.location },
    { label: "Country", value: <CountryWithFlag country={worker.country} /> },
    {
      label: "Email",
      value: (
        <a href={`mailto:${worker.email}`} className="underline">
          {worker.email}
        </a>
      ),
    },
    { label: "Started", value: formatDate(worker.startDate) },
  ];
}

function Summary({
  worker,
  viewer,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
}) {
  return (
    <>
      <span>{worker.role}</span>
      <WorkerStatusBadge status={worker.status} />
      <span className="text-foreground">
        <AccountName worker={worker} viewer={viewer} />
      </span>
    </>
  );
}

// ---------------------------------------------------------------------------
// A: the record's page as it is today, alone. No list column, no way back
// (there's nowhere to go back to), the record's name is the page's title.

function VariantA({
  worker,
  viewer,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
}) {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col gap-4 p-6">
      <RecordHeader
        title={worker.name}
        badges={worker.archived && <ArchivedBadge />}
        actions={<Actions worker={worker} viewer={viewer} />}
        summary={<Summary worker={worker} viewer={viewer} />}
        details={details(worker)}
      />
      <Tabs worker={worker} />
      <Outlet />
    </main>
  );
}

// ---------------------------------------------------------------------------
// B: the App keeps a heading that says whose this is, and why there's no
// list; the record sits in a card under it. An Account Owner keeps Add.

function VariantB({
  worker,
  viewer,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
}) {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <header className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">
            {viewer === "worker" ? "Your details" : "Your worker"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {viewer === "worker"
              ? "What your account holds about you."
              : `The only worker on ${worker.account?.name ?? "your accounts"}.`}
          </p>
        </div>
        {viewer === "owner" && (
          <Button size="sm" asChild>
            <Link to="/workers/new">
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Link>
          </Button>
        )}
      </header>
      <section className="flex max-w-3xl flex-col gap-4 rounded-lg border p-4">
        <RecordHeader
          title={worker.name}
          badges={worker.archived && <ArchivedBadge />}
          actions={<Actions worker={worker} viewer={viewer} />}
          summary={<Summary worker={worker} viewer={viewer} />}
          details={details(worker)}
        />
      </section>
      <div className="flex max-w-3xl flex-col gap-4">
        <Tabs worker={worker} />
        <Outlet />
      </div>
    </main>
  );
}

// ---------------------------------------------------------------------------
// C: the App keeps its two panes. Where the list was, the record's identity
// and details, stacked like a profile; the tabs fill the rest.

function VariantC({
  worker,
  viewer,
}: {
  worker: WorkerWithAccount;
  viewer: Viewer;
}) {
  const initials = worker.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <aside className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <div className="flex size-16 items-center justify-center rounded-full bg-muted text-xl font-semibold">
          {initials}
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{worker.name}</h1>
            {worker.archived && <ArchivedBadge />}
          </div>
          <span className="text-muted-foreground">{worker.role}</span>
          <span className="flex items-center gap-2 text-sm">
            <WorkerStatusBadge status={worker.status} />
            <AccountName worker={worker} viewer={viewer} />
          </span>
        </div>
        <dl className="flex flex-col gap-2 text-sm">
          {details(worker).map((detail) => (
            <div key={detail.label} className="flex flex-col">
              <dt className="text-muted-foreground">{detail.label}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
        <Actions worker={worker} viewer={viewer} stacked />
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        <Tabs worker={worker} />
        <Outlet />
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// None.

/**
 * An Account Owner whose Accounts have no Workers still has the App (ADR
 * decision in #310): it shows an empty App they can Add from.
 */
function OwnsNoWorkers({ variant }: { variant: string }) {
  return (
    <main
      className={cn(
        "flex min-h-svh flex-col gap-4 p-6",
        variant === "A" && "mx-auto max-w-3xl",
      )}
    >
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">
          {variant === "B" ? "Your workers" : "Workers"}
        </h1>
        <Button size="sm" asChild>
          <Link to="/workers/new">
            <PlusIcon aria-hidden className="size-4" />
            Add
          </Link>
        </Button>
      </header>
      <EmptyState icon={UsersIcon}>
        No workers on your accounts yet. Add one to see them here.
      </EmptyState>
    </main>
  );
}

/**
 * A User who sees no Worker isn't offered the App, but can reach its
 * address: "Not permitted", in the App's place, as chrome's NotPermitted
 * does for Administrators' Apps, but saying why.
 */
function SeesNone() {
  return (
    <main className="container mx-auto flex flex-col gap-2 p-4 pt-16">
      <title>Not permitted</title>
      <NoSymbolIcon aria-hidden className="size-5 text-muted-foreground" />
      <h1 className="text-xl font-semibold">Not permitted</h1>
      <p className="text-muted-foreground">
        There are no workers here for you to see.
      </p>
    </main>
  );
}
