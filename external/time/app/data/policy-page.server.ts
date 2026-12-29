import { pageOf } from "@poc/db/paging";
import type { ChangeEntry } from "@poc/ui/components/changes-tab";

import type { GridLayer } from "../components/policy-grid";
import type { Entitlement, NoneYet } from "../lib/balances";
import {
  templateToCompare,
  wordsDifferences,
  type WordsDifference,
} from "../lib/country-templates/comparing";
import {
  newerTemplate,
  templateForLayer,
} from "../lib/country-templates/index";
import type { AdoptableTemplate } from "../lib/country-templates/template";
import type { LeaveYearBounds } from "../lib/leave-year";
import {
  type LeaveYearUnit,
  policyHref,
  policyName,
  type Type,
} from "../lib/policies";
import {
  isCountrys,
  isUnderCountrys,
  setsNothing,
} from "../lib/effective-policy";
import { hiddenBetween, notReachedBy, replacedBy } from "../lib/hidden-types";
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
 * differs from its Country's or Region's template.
 */
export type PolicyView = "settings" | "changes" | "template";

/** What changed in a Policy's template since the version it's at. */
export interface NewerTemplate {
  /** Its newest version. */
  version: number;
  /** The version it's compared with: the one last dealt with, or adopted. */
  since: { version: number; dealtWith: boolean };
  /** How the newest's settings differ from that one's. */
  differences: PolicyDifference[];
  /** What else it says that differs. */
  words: WordsDifference[];
  /** The Types not compared as they're Archived, by name. */
  archived: string[];
}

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
  /**
   * For an Account Policy for a whole Country, the ids of the Types its Regions'
   * Policies set, which its Workers have from those but where it sets them.
   */
  replaces: string[];
  /** Today, which a Required Timesheet's date starts from. */
  today: string;
  /** Whether it's empty, so it can be removed. */
  removable: boolean;
  view: PolicyView;
  /** Whether its Country or Region has a template to compare it with. */
  comparable: boolean;
  /** In the template view, how it differs from that, and what to know of it. */
  comparison?: {
    template: AdoptableTemplate;
    differences: PolicyDifference[];
  };
  /** What changed in its template since, where there's a version nobody has dealt with. */
  newer?: NewerTemplate;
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
    setsNothing(policy) &&
    // A Country's has none under it, for a Region or an Account.
    (!isCountrys(policy) ||
      !listed.some(
        (entry) => entry.country === policy.country && isUnderCountrys(entry),
      ));

  const above = layersAbove(inUse, policy);
  const template = templateForLayer(policy);
  const view = asked === "template" && !template ? "settings" : asked;
  let comparison: PolicyPageData["comparison"];
  if (view === "template" && template) {
    const compared = templateToCompare(template, types);
    comparison = {
      template: compared.template,
      differences: policyDifferences(
        [...above, policy],
        [...above, compared.layer],
        compared.types,
      ),
    };
  }

  const newer = newerSince(policy, above, types);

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
    stack: [...above, policy].map(namedIn(listed)),
    types,
    workers,
    workersPaging,
    accounts,
    notReached: notReachedBy(listed, policy),
    hidden,
    replaces: replacedBy(listed, policy),
    today,
    removable,
    view,
    comparable: template !== undefined,
    ...(comparison && { comparison }),
    ...(newer && { newer }),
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

/**
 * What changed in the template `policy` was adopted from, each version
 * compared as it would be under the layers `above`, if there's a newer one
 * than it has dealt with.
 */
function newerSince(
  policy: Policy,
  above: readonly Policy[],
  types: readonly Type[],
): NewerTemplate | undefined {
  const versions = newerTemplate(policy);
  if (!versions) return undefined;
  const newest = templateToCompare(versions.newest, types);
  const since = templateToCompare(versions.since, types);
  return {
    version: versions.newest.version,
    since: {
      version: versions.since.version,
      dealtWith: versions.since.version > policy.template!.version,
    },
    differences: policyDifferences(
      [...above, newest.layer],
      [...above, since.layer],
      newest.types,
    ),
    words: wordsDifferences(newest.template, since.template),
    archived: [
      ...new Set([...newest.template.archived, ...since.template.archived]),
    ],
  };
}

/** `layer`'s entry in the list of Policies, if it's there. */
const listedOf = (listed: ListedPolicy[], layer: Policy) =>
  listed.find((entry) => entry.id === layer.id);
