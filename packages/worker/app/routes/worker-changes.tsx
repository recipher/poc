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
import { WorkerPayGroup } from "../components/worker-pay-group";
import {
  accountIdsOf,
  workerDataContext,
  type Worker,
  type WorkerChangesPage,
} from "../data/workers.server";
import { listSearchOf, tabPageOf, tabSearchFor } from "../lib/search";
import {
  legalEntitiesViewable,
  viewableAccounts,
} from "../lib/worker-actions.server";

import type { Route } from "./+types/worker-changes";

function fieldsOf(
  { accounts, payGroups }: Pick<WorkerChangesPage, "accounts" | "payGroups">,
  viewable: readonly string[],
  openable: readonly (string | null)[],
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
    payGroupId: {
      label: workerFields.payGroupId,
      format: (value) => {
        if (value !== null && typeof value !== "string") return rawValue(value);
        const payGroup = (value && payGroups[value]) || null;
        return (
          <WorkerPayGroup
            payGroupId={value}
            payGroup={payGroup}
            linked={payGroup !== null && openable.includes(payGroup.accountId)}
          />
        );
      },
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
    serviceDate: { label: workerFields.serviceDate, format: dateValue },
    leavingDate: { label: workerFields.leavingDate, format: dateValue },
    archived: { label: "Archived", format: yesNo },
  } satisfies Record<Exclude<keyof Worker, "id">, ChangeField>;
}

export async function loader({ request, params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `worker:${params.id}`);
  const page = tabPageOf(new URL(request.url).search, "changes-page");
  const changes = await context
    .get(workerDataContext)
    .listChanges(params.id, { page });
  const [viewable, openable] = await Promise.all([
    viewableAccounts(context, accountIdsOf(changes)),
    legalEntitiesViewable(
      context,
      Object.values(changes.payGroups).map(({ accountId }) => accountId),
    ),
  ]);
  return { ...changes, viewable, openable };
}

export default function WorkerChanges({ loaderData }: Route.ComponentProps) {
  const { changes, page, pages, accounts, payGroups, viewable, openable } =
    loaderData;
  const { pathname, search } = useLocation();

  return (
    <ChangesTab
      changes={changes}
      page={page}
      pages={pages}
      fields={fieldsOf({ accounts, payGroups }, viewable, openable)}
      href={(to) =>
        pathname + tabSearchFor(listSearchOf(search), "changes-page", to)
      }
      renderLink={({ href, ...props }) => (
        <Link to={href} preventScrollReset {...props} />
      )}
    />
  );
}
