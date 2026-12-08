import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { formatDate } from "@poc/ui/lib/date";
import { useNudges } from "@poc/nudge/react-router";
import { data, Form, Link, Outlet, useLocation } from "react-router";

import { ArchiveAccount } from "../components/archive-account";
import { PlanBadge, StatusBadge } from "../components/badges";
import { accountDataContext, type Account } from "../data/accounts.server";
import { toAccount } from "../lib/account-form.server";
import { useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/account";

/** What the Account's page hands its tabs: the Account it loaded. */
export interface AccountOutletContext {
  account: Account;
}

/**
 * The Account's tabs, each a child route at the Account's address plus
 * `path`. Another tab is another child route and another entry here.
 */
const tabs = [
  { label: "Notes", path: "" },
  { label: "Workers", path: "/workers" },
  { label: "Changes", path: "/changes" },
];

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

/**
 * Keeps the page as it was, with an error toast, if an Archive or restore
 * fails. Each form submits the Account's `name` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.account.name ?? "Accounts" }];
}

/**
 * An Account's page: its header, with Edit, Archive or Restore and the
 * Account's details, above its tabs, so the details show on every tab, and
 * the current tab below them.
 */
export default function Account({ loaderData }: Route.ComponentProps) {
  const { account } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `/accounts/${account.id}`;
  // Changes to this Account show without a reload; other Accounts' don't
  // refetch it.
  useNudges({ kinds: ["account"], id: account.id });
  useSubmissionToast();

  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/", search }}
        aria-label="All accounts"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <RecordHeader
        title={account.name}
        badges={account.archived && <ArchivedBadge />}
        actions={
          account.archived ? (
            // Restoring is quick to undo, so it doesn't ask.
            <Form method="post">
              <input type="hidden" name="name" value={account.name} />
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
          )
        }
        summary={
          <>
            <span>Owned by {account.ownerEmail}</span>
            <PlanBadge plan={account.plan} />
            <StatusBadge status={account.status} />
          </>
        }
        details={[
          {
            label: "Country",
            value: <CountryWithFlag country={account.country} />,
          },
          { label: "Seats", value: account.seats },
          { label: "Customer since", value: formatDate(account.customerSince) },
        ]}
      />
      <TabBar
        label="Account"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet context={{ account } satisfies AccountOutletContext} />
    </article>
  );
}
