// PROTOTYPE (wayfinder #318), throwaway: lives only on prototype/318-one-record.
//
// Three variants of the Account App when its User sees only one Account,
// switchable with ?variant=A|B|C, seen with ?as=owner|nobody. Real data: the
// Account in the address stands in for "the one Account". Try an Archived
// one's id too.
import { PencilIcon } from "@heroicons/react/16/solid";
import { NoSymbolIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { PrototypeSwitcher } from "@poc/ui/components/prototype-switcher";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { formatDate } from "@poc/ui/lib/date";
import { data, Link, Outlet, useLocation, useSearchParams } from "react-router";

import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext, type Account } from "../data/accounts.server";

import type { Route } from "./+types/prototype-one-record";

const variants = [
  { key: "A", label: "Just the record" },
  { key: "B", label: "App heading, record card" },
  { key: "C", label: "Profile split" },
];
const viewers = [
  { key: "owner", label: "Account Owner, one Account" },
  { key: "nobody", label: "sees no Account" },
];

export async function loader({ params, context }: Route.LoaderArgs) {
  const account = await context.get(accountDataContext).findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  return { account };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.account.name ?? "Accounts" }];
}

export default function PrototypeOneRecord({
  loaderData,
}: Route.ComponentProps) {
  const { account } = loaderData;
  const [params, setParams] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const as = params.get("as") ?? "owner";

  return (
    <>
      {as === "nobody" ? (
        <SeesNone />
      ) : variant === "B" ? (
        <VariantB account={account} />
      ) : variant === "C" ? (
        <VariantC account={account} />
      ) : (
        <VariantA account={account} />
      )}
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
    </>
  );
}

function Tabs({ account }: { account: Account }) {
  const { pathname, search } = useLocation();
  const path = pathname.replace(/\/+$/, "");
  const base = `/prototype/one-record/${account.id}`;
  return (
    <TabBar
      label="Account"
      tabs={[
        { label: "Workers", path: "" },
        { label: "Notes", path: "/notes" },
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
 * An Account Owner edits their Account (not its Owner). Whether they may
 * Archive or restore it is open: here they can't, so an Archived Account
 * has no action at all.
 */
function Actions({ account }: { account: Account }) {
  if (account.archived) return null;
  return (
    <Button variant="outline" size="sm" asChild>
      <Link to={`/accounts/${account.id}/edit`}>
        <PencilIcon aria-hidden className="size-4" />
        Edit
      </Link>
    </Button>
  );
}

function details(account: Account) {
  return [
    { label: "Country", value: <CountryWithFlag country={account.country} /> },
    { label: "Seats", value: account.seats },
    { label: "Customer since", value: formatDate(account.customerSince) },
  ];
}

/** The Owner is the viewer, so it says "you", not their own email. */
function Summary({ account }: { account: Account }) {
  return (
    <>
      <span>Owned by you</span>
      <PlanBadge plan={account.plan} />
      <StatusBadge status={account.status} />
    </>
  );
}

// A: the record's page as it is today, alone, with no way back.
function VariantA({ account }: { account: Account }) {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col gap-4 p-6">
      <RecordHeader
        title={account.name}
        badges={account.archived && <ArchivedBadge />}
        actions={<Actions account={account} />}
        summary={<Summary account={account} />}
        details={details(account)}
      />
      <Tabs account={account} />
      <Outlet />
    </main>
  );
}

// B: an App heading saying whose this is; the record in a card under it.
function VariantB({ account }: { account: Account }) {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Your account</h1>
        <p className="text-sm text-muted-foreground">
          The account you own, and the workers who work for it.
        </p>
      </header>
      <section className="flex max-w-3xl flex-col gap-4 rounded-lg border p-4">
        <RecordHeader
          title={account.name}
          badges={account.archived && <ArchivedBadge />}
          actions={<Actions account={account} />}
          summary={<Summary account={account} />}
          details={details(account)}
        />
      </section>
      <div className="flex max-w-3xl flex-col gap-4">
        <Tabs account={account} />
        <Outlet />
      </div>
    </main>
  );
}

// C: two panes kept; the Account's identity where the list was.
function VariantC({ account }: { account: Account }) {
  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <aside className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{account.name}</h1>
            {account.archived && <ArchivedBadge />}
          </div>
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Summary account={account} />
          </span>
        </div>
        <dl className="flex flex-col gap-2 text-sm">
          {details(account).map((detail) => (
            <div key={detail.label} className="flex flex-col">
              <dt className="text-muted-foreground">{detail.label}</dt>
              <dd>{detail.value}</dd>
            </div>
          ))}
        </dl>
        <Actions account={account} />
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        <Tabs account={account} />
        <Outlet />
      </section>
    </main>
  );
}

/** A User who Owns no Account isn't offered the App; by address, this. */
function SeesNone() {
  return (
    <main className="container mx-auto flex flex-col gap-2 p-4 pt-16">
      <title>Not permitted</title>
      <NoSymbolIcon aria-hidden className="size-5 text-muted-foreground" />
      <h1 className="text-xl font-semibold">Not permitted</h1>
      <p className="text-muted-foreground">
        There are no accounts here for you to see.
      </p>
    </main>
  );
}
