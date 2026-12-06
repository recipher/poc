import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { useNudges } from "@poc/nudge/react-router";
import { data, Form, Link, useLocation } from "react-router";

import { ArchiveAccount } from "../components/archive-account";
import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext } from "../data/accounts.server";
import { toAccount } from "../lib/account-form.server";
import { formatDate } from "../lib/format";

import type { Route } from "./+types/account";

export async function loader({ params, context }: Route.LoaderArgs) {
  const account = await context.get(accountDataContext).findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  return { account };
}

/** Archives or restores the Account, as the form's `intent` says. */
export async function action({ request, params, context }: Route.ActionArgs) {
  const intent = (await request.formData()).get("intent");
  const accounts = context.get(accountDataContext);
  const written =
    intent === "archive"
      ? await accounts.archiveAccount(params.id)
      : intent === "restore"
        ? await accounts.restoreAccount(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return toAccount(request, params.id);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.account.name ?? "Accounts" }];
}

export default function Account({ loaderData }: Route.ComponentProps) {
  const { account } = loaderData;
  const { search } = useLocation();
  // Changes to this Account show without a reload; other Accounts' don't
  // refetch it.
  useNudges({ kinds: ["account"], id: account.id });

  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/", search }}
        aria-label="All accounts"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{account.name}</h2>
            {account.archived && <ArchivedBadge />}
          </div>
          <p className="text-sm text-muted-foreground">
            Owned by {account.owner}
          </p>
        </div>
        {account.archived ? (
          // Restoring is quick to undo, so it doesn't ask.
          <Form method="post">
            <Button
              type="submit"
              name="intent"
              value="restore"
              variant="outline"
              size="sm"
            >
              <ArrowUturnLeftIcon aria-hidden className="size-4" />
              Restore
            </Button>
          </Form>
        ) : (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to={{ pathname: `/accounts/${account.id}/edit`, search }}>
                <PencilIcon aria-hidden className="size-4" />
                Edit
              </Link>
            </Button>
            <ArchiveAccount name={account.name} />
          </div>
        )}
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
        <dd>
          <CountryWithFlag country={account.country} />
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
