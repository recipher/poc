import { pageOf } from "@poc/db/paging";
import type { ChangeEntry } from "@poc/ui/components/changes-tab";

import type { GridLayer } from "../components/policy-grid";
import type { Entitlement, NoneYet } from "../lib/balances";
import type { LeaveYearBounds } from "../lib/leave-year";
import {
  type DayUnit,
  policyHref,
  policyName,
  type Type,
} from "../lib/policies";
import { entitlementsOfWorkers } from "./entitlements-page.server";
import type { EntitlementsData } from "./entitlements.server";
import type {
  ListedPolicy,
  PoliciesData,
  Policy,
  WorkerUnder,
} from "./policies-data";

/** Which of a Policy page's views shows: its grid, or its Changes. */
export type PolicyView = "settings" | "changes";

/** What a Policy's page shows, whichever layer it's at. */
export interface PolicyPageData {
  /** Its stack, the Default first and the Policy itself last, each named. */
  stack: GridLayer[];
  types: Type[];
  /**
   * The Workers it's a layer of, Archived ones aside, each with the
   * Leave year they're in and their Entitlements in it.
   */
  workers: (WorkerUnder & {
    leaveYear: LeaveYearBounds;
    entitlements: {
      type: Pick<Type, "id" | "name">;
      /** What it's counted in: in hours, its figures are minutes. */
      unit: DayUnit;
      entitlement: Entitlement;
      /** What's to come and when, where it's nothing. */
      noneYet?: NoneYet;
    }[];
  })[];
  /** Which page of the Workers it lists, of how many, and how many in all. */
  workersPaging: { page: number; pages: number; total: number };
  /** For a Country Policy, its Account Policies, named, with their addresses. */
  accounts: { id: string; name: string; href: string }[];
  /** Today, which a Required Timesheet's date starts from. */
  today: string;
  /** Whether it's empty, so it can be removed. */
  removable: boolean;
  view: PolicyView;
  /** In the Changes view, a page of its History and every Type's. */
  changes?: {
    changes: ChangeEntry[];
    page: number;
    pages: number;
    /** Each Type's name, by id, to label a Policy Change's fields. */
    typeNames: Record<string, string>;
    /** Each Account's name, by id. */
    accountNames: Record<string, string>;
  };
}

/** The view and Changes page a Policy page's address asks for. */
export function viewOf(request: Request) {
  const search = new URL(request.url).searchParams;
  const view: PolicyView =
    search.get("view") === "changes" ? "changes" : "settings";
  const page = Number(search.get("changes-page") ?? 1);
  return {
    view,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    workersPage: pageOf(search.get("workers-page")),
  };
}

/**
 * A Change as the Changes view shows it: a Type's says which Type it's
 * to, and removing and reviving a Policy, which are `edited` Changes, show
 * as Removed and Added again.
 */
function shownChange(
  change: Awaited<ReturnType<PoliciesData["policyChanges"]>>["changes"][number],
  typeNames: Record<string, string>,
): ChangeEntry {
  const { record, recordId, kind, before, after } = change;
  const shown = {
    id: change.id,
    kind,
    by: change.by,
    at: change.at,
    before,
    after,
    ...(change.reason && { reason: change.reason }),
  };
  if (record === "type") {
    return { ...shown, subject: `Type ${typeNames[recordId] ?? recordId}` };
  }
  if (kind === "edited" && "removed" in after) {
    // The kind says it: the Policy's other fields don't change.
    const without = (fields: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(fields).filter(([key]) => key !== "removed"),
      );
    return {
      ...shown,
      kind: after.removed ? "Removed" : "Added again",
      before: before && without(before),
      after: without(after),
    };
  }
  return shown;
}

/**
 * What `policy`'s page shows, in `view`: its stack from `inUse`, the
 * Policies in use as listed, every Type, page `workersPage` of the Workers
 * under it with their Entitlements on `today`, Adjustments from
 * `entitlements` included, and in the Changes view page `page` of its
 * Changes.
 */
export async function policyPageData(
  policies: PoliciesData,
  entitlements: Pick<
    EntitlementsData,
    "adjustmentsOf" | "carryOversOf" | "heldHolidaysOf"
  >,
  policy: Policy,
  {
    view,
    page,
    workersPage = 1,
  }: { view: PolicyView; page: number; workersPage?: number },
  today: string,
): Promise<PolicyPageData> {
  const [listed, types, underPage] = await Promise.all([
    policies.listPolicies(),
    policies.listTypes(),
    policies.workersUnder(policy, { page: workersPage }),
  ]);
  const { workers: under, ...workersPaging } = underPage;
  const underIds = under.map(({ id }) => id);
  const [adjustments, carryOvers, held] = await Promise.all([
    entitlements.adjustmentsOf(underIds),
    entitlements.carryOversOf(underIds),
    entitlements.heldHolidaysOf(underIds),
  ]);
  const theirs = await entitlementsOfWorkers(policies, {
    workers: under,
    adjustments,
    carryOvers,
    held,
    today,
  });
  const workers = under.map((worker) => ({
    ...worker,
    ...theirs.get(worker.id)!,
  }));
  const named = (layer: Policy): GridLayer => ({
    ...layer,
    name: policyName(layer, listedOf(listed, layer)?.accountName),
  });
  const above: Policy[] = [];
  if (policy.country !== null) above.push(await policies.defaultPolicy());
  if (policy.accountId !== null) {
    const country = await policies.policyAt(policy.country!, null);
    if (country) above.push(country);
  }
  const accounts =
    policy.country !== null && policy.accountId === null
      ? listed
          .filter(
            (entry) => entry.country === policy.country && entry.accountId,
          )
          .map((entry) => ({
            id: entry.id,
            name: entry.accountName ?? "Unknown account",
            href: policyHref(entry),
          }))
      : [];
  const removable =
    policy.country !== null &&
    policy.leaveYear === null &&
    policy.holidays === null &&
    policy.timesheet === null &&
    policy.standardDay === null &&
    policy.fullTimeWeek === null &&
    Object.keys(policy.entries).length === 0 &&
    accounts.length === 0;

  let changes: PolicyPageData["changes"];
  if (view === "changes") {
    const typeNames = Object.fromEntries(
      types.map((type) => [type.id, type.name]),
    );
    const accountNames = Object.fromEntries(
      (await policies.listAccounts()).map((account) => [
        account.id,
        account.name,
      ]),
    );
    const read = await policies.policyChanges(policy.id, page);
    changes = {
      changes: read.changes.map((change) => shownChange(change, typeNames)),
      page: read.page,
      pages: read.pages,
      typeNames,
      accountNames,
    };
  }

  return {
    stack: [...above, policy].map(named),
    types,
    workers,
    workersPaging,
    accounts,
    today,
    removable,
    view,
    changes,
  };
}

/** `layer`'s entry in the list of Policies, if it's there. */
const listedOf = (listed: ListedPolicy[], layer: Policy) =>
  listed.find((entry) => entry.id === layer.id);
