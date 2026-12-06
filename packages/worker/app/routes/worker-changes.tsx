import {
  ChangesTab,
  countryValue,
  dateValue,
  isOneOf,
  rawValue,
  yesNo,
  type ChangeField,
} from "@poc/ui/components/changes-tab";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { Link, useLocation } from "react-router";

import { workerStatuses } from "../../db/values.ts";
import { WorkerAccount } from "../components/worker-account";
import {
  workerDataContext,
  type Worker,
  type WorkerChangesPage,
} from "../data/workers.server";
import { changesPageOf, changesSearchFor, listSearchOf } from "../lib/search";

import type { Route } from "./+types/worker-changes";

/**
 * A Worker's fields, in the order the Changes tab lists them, labelled as
 * the form labels them and shown as the Details tab shows them. Its Account
 * shows by its current name from `accounts`, as `listChanges` gives them.
 */
function fieldsOf(accounts: WorkerChangesPage["accounts"]) {
  return {
    name: { label: "Name" },
    role: { label: "Role" },
    accountId: {
      label: "Account",
      format: (value) =>
        value === null || typeof value === "string" ? (
          <WorkerAccount
            accountId={value}
            account={(value && accounts[value]) || null}
          />
        ) : (
          rawValue(value)
        ),
    },
    location: { label: "Location" },
    status: {
      label: "Status",
      format: (value) =>
        isOneOf(workerStatuses, value) ? (
          <WorkerStatusBadge status={value} />
        ) : (
          rawValue(value)
        ),
    },
    country: { label: "Country", format: countryValue },
    email: { label: "Email" },
    startDate: { label: "Start date", format: dateValue },
    archived: { label: "Archived", format: yesNo },
  } satisfies Record<Exclude<keyof Worker, "id">, ChangeField>;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const page = changesPageOf(new URL(request.url).search);
  return context.get(workerDataContext).listChanges(params.id, { page });
}

/**
 * The Worker's Changes tab: a page of its History, newest first. Its page
 * is `changes-page`, which only its own Pager sets.
 */
export default function WorkerChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages, accounts } = loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fieldsOf(accounts)}
      // Previous and Next keep the list's search, so it doesn't reset.
      href={(to) => pathname + changesSearchFor(listSearchOf(search), to)}
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
