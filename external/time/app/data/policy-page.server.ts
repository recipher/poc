import { pageOf } from "@poc/db/paging";
import type { ChangeEntry } from "@poc/ui/components/changes-tab";

import type { GridLayer } from "../components/policy-grid";
import type { Entitlement, NoneYet } from "../lib/balances";
import { templateToCompare } from "../lib/country-templates/comparing";
import { templateFor } from "../lib/country-templates/index";
import type { AdoptableTemplate } from "../lib/country-templates/template";
import type { LeaveYearBounds } from "../lib/leave-year";
import {
  type LeaveYearUnit,
  policyHref,
  policyName,
  type Type,
} from "../lib/policies";
import { depthOf } from "../lib/effective-policy";
import { hiddenBetween, notReachedBy } from "../lib/hidden-types";
import {
  type PolicyDifference,
  policyDifferences,
} from "../lib/policy-differences";
import type { EntitlementsData } from "./entitlements.server";
import type {
  ListedPolicy,
  PoliciesData,
  Policy,
  WorkerUnder,
} from "./policies-data";
import { layersAbove } from "./policy-layers.server";

/**
 * Which of a Policy page's views shows: its grid, its Changes, or how it
 * differs from its Country's template.
 */
export type PolicyView = "settings" | "changes" | "template";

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
      unit: LeaveYearUnit;
      entitlement: Entitlement;
      /** What's to come and when, where it's nothing. */
      noneYet?: NoneYet;
    }[];
  })[];
  /** Which page of the Workers it lists, of how many, and how many in all. */
  workersPaging: { page: number; pages: number; total: number };
  /**
   * For a Country Policy, the Account Policies for the whole Country, or for a
   * Region Policy, those for the Region, named, with their addresses.
   */
  accounts: { id: string; name: string; href: string }[];
  /**
   * For a Region Policy, the Account Policies whose Workers it doesn't reach
   * for the Types they set (`notReachedBy`).
   */
  notReached: ListedPolicy[];
  /**
   * For a Region Policy, the Account Policies that hide what it says of a
   * Type, or for an Account Policy, the Region Policies whose it hides, each
   * named, with its address and the Types' names.
   */
  hidden: { id: string; name: string; href: string; types: string[] }[];
  /** Today, which a Required Timesheet's date starts from. */
  today: string;
  /** Whether it's empty, so it can be removed. */
  removable: boolean;
  view: PolicyView;
  /** Whether it's a Country Policy whose Country has a template to compare it with. */
  comparable: boolean;
  /** In the template view, how it differs from that, and what to know of it. */
  comparison?: {
    template: AdoptableTemplate;
    differences: PolicyDifference[];
  };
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
  const asked = search.get("view");
  const view: PolicyView =
    asked === "changes" || asked === "template" ? asked : "settings";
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
  // The kind says it, of one removed, revived or added.
  const without = (fields: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(fields).filter(([key]) => key !== "removed"),
    );
  return {
    ...shown,
    ...(kind === "edited" &&
      "removed" in after && {
        kind: after.removed ? "Removed" : "Added again",
      }),
    before: before && without(before),
    after: without(after),
  };
}

/**
 * What `policy`'s page shows, in `view`: its stack from `inUse`, the
 * Policies in use as listed, every Type, page `workersPage` of the Workers
 * under it with their Entitlements on `today`, from `entitlements`, and in
 * the Changes view page `page` of its Changes. The template view of a Policy
 * with none to compare it with is its grid.
 */
export async function policyPageData(
  policies: PoliciesData,
  entitlements: Pick<EntitlementsData, "leaveYearFigures">,
  policy: Policy,
  {
    view: asked,
    page,
    workersPage = 1,
  }: { view: PolicyView; page: number; workersPage?: number },
  today: string,
): Promise<PolicyPageData> {
  const [inUse, listed, types, underPage] = await Promise.all([
    policies.policiesInUse(),
    policies.listPolicies(),
    policies.listTypes(),
    policies.workersUnder(policy, { page: workersPage }),
  ]);
  const { workers: under, ...workersPaging } = underPage;
  const figures = await entitlements.leaveYearFigures(
    under.map(({ id }) => id),
    { today },
  );
  const workers = under.flatMap((worker) => {
    const year = figures.get(worker.id)?.years[0];
    if (!year) return [];
    return [
      {
        ...worker,
        leaveYear: year.leaveYear.bounds,
        entitlements: year.balances.map(
          ({ type: { id, name }, unit, entitlement, noneYet }) => ({
            type: { id, name },
            unit,
            entitlement,
            ...(noneYet && { noneYet }),
          }),
        ),
      },
    ];
  });
  const accounts =
    policy.country !== null && policy.accountId === null
      ? listed
          .filter(
            (entry) =>
              entry.country === policy.country &&
              entry.region === policy.region &&
              entry.accountId,
          )
          .map((entry) => ({
            id: entry.id,
            name: entry.accountName ?? "Unknown account",
            href: policyHref(entry),
          }))
      : [];
  const own = listedOf(listed, policy);
  const hidden = (own ? hiddenBetween(listed, own) : []).map(
    ({ policy: other, types }) => ({
      id: other.id,
      name: policyName(other, other.accountName),
      href: policyHref(other),
      types: types.map(({ name }) => name),
    }),
  );
  const removable =
    policy.country !== null &&
    policy.leaveYear === null &&
    policy.holidays === null &&
    policy.timesheet === null &&
    policy.standardDay === null &&
    policy.fullTimeWeek === null &&
    Object.keys(policy.entries).length === 0 &&
    // A Country's has none under it, for a Region or an Account.
    (depthOf(policy) !== 1 ||
      !listed.some(
        (entry) => entry.country === policy.country && depthOf(entry) > 1,
      ));

  // Only a Country's Policy has one to be compared with.
  const template =
    policy.country !== null && depthOf(policy) === 1
      ? templateFor(policy.country)
      : undefined;
  const view = asked === "template" && !template ? "settings" : asked;
  let comparison: PolicyPageData["comparison"];
  if (view === "template" && template) {
    const compared = templateToCompare(template, types);
    const above = [await policies.defaultPolicy()];
    comparison = {
      template: compared.template,
      differences: policyDifferences(
        [...above, policy],
        [...above, compared.layer],
        compared.types,
      ),
    };
  }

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
    stack: [...layersAbove(inUse, policy), policy].map(namedIn(listed)),
    types,
    workers,
    workersPaging,
    accounts,
    notReached: notReachedBy(listed, policy),
    hidden,
    today,
    removable,
    view,
    comparable: template !== undefined,
    ...(comparison && { comparison }),
    changes,
  };
}

/** A Policy as its column in a grid, named from `listed`, the Policies in use as listed. */
export const namedIn =
  (listed: ListedPolicy[]) =>
  (layer: Policy): GridLayer => ({
    ...layer,
    name: policyName(layer, listedOf(listed, layer)?.accountName),
  });

/** `layer`'s entry in the list of Policies, if it's there. */
const listedOf = (listed: ListedPolicy[], layer: Policy) =>
  listed.find((entry) => entry.id === layer.id);
