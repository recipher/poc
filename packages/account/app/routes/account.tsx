import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Flag } from "@poc/ui/components/flag";
import { countryName } from "@poc/ui/lib/countries";
import { data, Link, useLocation } from "react-router";

import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext } from "../data/accounts.server";
import { formatDate } from "../lib/format";

import type { Route } from "./+types/account";

export async function loader({ params, context }: Route.LoaderArgs) {
  const account = await context.get(accountDataContext).findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  return { account };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.account.name ?? "Accounts" }];
}

export default function Account({ loaderData }: Route.ComponentProps) {
  const { account } = loaderData;
  const { search } = useLocation();

  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/", search }}
        aria-label="All accounts"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <header className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{account.name}</h2>
        <p className="text-sm text-muted-foreground">
          Owned by {account.owner}
        </p>
      </header>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Plan</dt>
        <dd>
          <PlanBadge plan={account.plan} />
        </dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusBadge status={account.status} />
        </dd>
        <dt className="text-muted-foreground">Country</dt>
        <dd className="flex items-center gap-2">
          <Flag
            country={account.country}
            decorative
            className="h-4 w-auto shrink-0"
          />
          {countryName(account.country)}
        </dd>
        <dt className="text-muted-foreground">Seats</dt>
        <dd>{account.seats}</dd>
        <dt className="text-muted-foreground">Customer since</dt>
        <dd>{formatDate(account.customerSince)}</dd>
      </dl>
      {/* Far enough down that opening `#notes` has to scroll to it. */}
      <section id="notes" className="mt-[150vh]">
        <h3 className="text-lg font-semibold">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    </article>
  );
}
