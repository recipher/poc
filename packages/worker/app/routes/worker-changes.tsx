import { workerFields } from "@poc/events";
import {
  ChangesTab,
  countryValue,
  dateValue,
  isOneOf,
  labelled,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { regionValue } from "@poc/ui/components/country-and-region";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { viewableRecord } from "@poc/fga/react-router.server";
import { Link, useLocation } from "react-router";

import { workerStatuses } from "../../db/values.ts";
import { WorkerAccount } from "../components/worker-account";
import {
  accountIdsOf,
  workerDataContext,
  type Worker,
  type WorkerChangesPage,
} from "../data/workers.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";
import { viewableAccounts } from "../lib/worker-actions.server";

import type { Route } from "./+types/worker-changes";

/**
 * A Worker's fields, labelled and in order as `@poc/events` gives them,
 * shown as the page's header shows them, then whether it's Archived. Its
 * Account shows by its current name from `accounts`, as `listChanges` gives
 * them, linked if it's one of `viewable`, the Accounts the User may view.
 */
function fieldsOf(
  accounts: WorkerChangesPage["accounts"],
  viewable: readonly string[],
) {
  return {
    ...labelled(workerFields),
    accountId: {
      label: workerFields.accountId,
      format: (value) =>
        value === null || typeof value === "string" ? (
          <WorkerAccount
            accountId={value}
            account={(value && accounts[value]) || null}
            linked={value !== null && viewable.includes(value)}
          />
        ) : (
          rawValue(value)
        ),
    },
    status: {
      label: workerFields.status,
      format: (value) =>
        isOneOf(workerStatuses, value) ? (
          <WorkerStatusBadge status={value} />
        ) : (
          rawValue(value)
        ),
    },
    country: { label: workerFields.country, format: countryValue },
    region: { label: workerFields.region, format: regionValue },
    startDate: { label: workerFields.startDate, format: dateValue },
    archived: { label: "Archived", format: yesNo },
  } satisfies Record<Exclude<keyof Worker, "id">, ChangeField>;
}

/**
 * A page of the Worker's History, Authors included, for whoever may view
 * the Worker, and which of its Accounts they may view. Not found for anyone
 * else.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `worker:${params.id}`);
  const page = tabPageOf(new URL(request.url).search, "changes-page");
  const changes = await context
    .get(workerDataContext)
    .listChanges(params.id, { page });
  return {
    ...changes,
    viewable: await viewableAccounts(context, accountIdsOf(changes)),
  };
}

/**
 * The Worker's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function WorkerChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages, accounts, viewable } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fieldsOf(accounts, viewable)}
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) =>
        pathname + tabSearchFor(listSearchOf(search), "changes-page", to)
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
