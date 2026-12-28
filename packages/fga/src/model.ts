// The model's names (ADR 0033): its one platform, the gated Apps, a User's
// object, the fixed tuples written with the model, and the links by which HR
// and Account teams cover records (ADR 0123).

import fs from "node:fs";
import { fileURLToPath } from "node:url";

export interface Tuple {
  user: string;
  relation: string;
  object: string;
}

export const platform = "platform:poc";

/**
 * The relation on an `account` that lets a User see its Legal Entities in
 * Entities, read-only, and so their Pay runs in Track (ADRs 0062, 0065): an
 * Account's Owner, Payroll managers and the members of an Account team that
 * covers it (ADR 0123) hold it. On a `payroll_provider`, it
 * lets its members see the Legal Entities it runs payroll for, in Entities
 * alone (ADR 0110).
 */
export const canViewLegalEntities = "can_view_legal_entities";

/**
 * On an `operations_team`: who may manage the Legal Entities it operates, in
 * Entities and Track (ADR 0127): its members and every Administrator. Which
 * Legal Entities those are is each App's to work out from its own records.
 */
export const canManageLegalEntities = "can_manage_legal_entities";

/**
 * On an `account`: who sees its Workers' names in Entities, as paid. Not an
 * Account team member (ADR 0123), though they see its Legal Entities.
 */
export const canViewPaidWorkers = "can_view_paid_workers";

/** On a `worker`: the members of the HR teams that cover them (ADR 0123). */
export const coveredByHr = "covered_by_hr";

/** On an `account`: the members of the Account teams that cover it (ADR 0123). */
export const coveredByAccountTeam = "covered_by_account_team";

/**
 * The Apps FGA gates. Home, Inbox and Settings aren't among them: every
 * User sees those.
 */
export const gatedApps = [
  "worker",
  "account",
  "access",
  "service",
  "holidays",
  "entities",
  "time",
  "track",
  "files",
] as const;

export type GatedApp = (typeof gatedApps)[number];

/**
 * The Unmigrated Applications FGA gates (`@poc/chrome`'s, with `gated`): an
 * `app:<slug>` like a gated App's, so the Shell's sidebar lists one only to
 * the Users who may view it. Nothing frames one, so no App's gate names it,
 * and no App writes its tuples, nor does the reconcile: it has only fixed
 * ones.
 */
export const gatedUnmigratedApplications = ["payroll"] as const;

export type GatedUnmigratedApplication =
  (typeof gatedUnmigratedApplications)[number];

export type Gated = GatedApp | GatedUnmigratedApplication;

export const gated: readonly Gated[] = [
  ...gatedApps,
  ...gatedUnmigratedApplications,
];

/**
 * The tuples written with the model, not by any App: each gated App's and
 * Unmigrated Application's `platform`, and the Account App as the Worker
 * App's `account_app`, so whoever owns an Account sees the Worker App and
 * may add Workers there, and as Payroll's, so whoever owns an Account sees
 * Payroll; and the Account App as Entities' `viewer_app`, so whoever owns
 * an Account sees Entities, read-only, for their Accounts' Legal Entities,
 * with no `can_create` there (ADR 0062). Nothing writes Payroll's or
 * Entities' `member`s directly, and nothing asks the `can_create` Payroll's
 * `account_app` incidentally grants. And the Worker App as Time's
 * `viewers_of`, so whoever may view the Worker App views Time, and no one
 * else, with no tuples per User (ADR 0065), and Entities as Track's
 * `viewers_of` the same way, so Track's viewers, and the Users of its
 * Tools, are Entities' but for Payroll provider members (ADR 0110). And every User as Holidays'
 * `tool_user`, so anyone may ask the Assistant about Holidays while only
 * Administrators view the App (ADR 0093). And the Worker App as Files'
 * `viewer_app`, so every Worker and Account Owner views Files, and no
 * Workforce manager, HR manager or HR team member for being one (ADR 0111).
 * Entities and Account write the rest of who views it, a tuple for each
 * member of a Payroll team or a Payroll provider (ADRs 0109, 0110), and for
 * each Payroll manager (ADR 0111). A deploy never deletes a tuple taken off
 * this list: that's done by hand.
 */
export const fixedTuples: Tuple[] = [
  ...gated.map((app) => ({
    user: platform,
    relation: "platform",
    object: `app:${app}`,
  })),
  { user: "app:account", relation: "account_app", object: "app:worker" },
  { user: "app:account", relation: "account_app", object: "app:payroll" },
  { user: "app:account", relation: "viewer_app", object: "app:entities" },
  { user: "app:worker", relation: "viewers_of", object: "app:time" },
  { user: "app:entities", relation: "viewers_of", object: "app:track" },
  { user: "app:worker", relation: "viewer_app", object: "app:files" },
  { user: "user:*", relation: "tool_user", object: "app:holidays" },
];

/**
 * A User's object: `user:<lowercased email>`. Throws on an email containing
 * `#` or `:`, which clash with FGA's syntax. The error doesn't name the
 * email, so a log of it holds none.
 */
export function userObject(email: string): string {
  const normalised = email.trim().toLowerCase();
  if (!normalised || /[#:]/.test(normalised)) {
    throw new Error(
      "FGA can't know a User by that email: an email can't be empty or contain # or :.",
    );
  }
  return `user:${normalised}`;
}

export function knownUserObject(email: string): string | undefined {
  try {
    return userObject(email);
  } catch {
    return undefined;
  }
}

export function administratorTuple(email: string): Tuple {
  return {
    user: userObject(email),
    relation: "administrator",
    object: platform,
  };
}

export const everyUser = "user:*";

/**
 * The tuple that lets `user`, a User's object or {@link everyUser}, use
 * External agents (ADR 0102). A script alone writes it.
 */
export function externalAgentTuple(user: string): Tuple {
  return { user, relation: "external_agent_user", object: platform };
}

/** By the codes its App keeps: `GB`, and `GB-SCT` if it has a Region. */
export interface Place {
  country?: string | null;
  region?: string | null;
}

/**
 * Links `object`, a `worker:<id>` or `account:<id>`, to both its Country and
 * its Region, for HR and Account teams to cover it (ADR 0123). None without a
 * Country, as in an outbox row's state from before states named one.
 */
export function recordCoverage(
  object: string,
  { country, region }: Place,
): Tuple[] {
  return [country, region].flatMap((code) =>
    code ? [{ user: `coverage:${code}`, relation: "coverage", object }] : [],
  );
}

/**
 * `state` in the Country or Region `code` alone, for {@link recordCoverage}
 * to name that link and no other: a `TupleSource`'s `linkedOnlyTo`.
 */
export const linkedOnlyTo = <State extends Place>(
  state: State,
  code: string,
): State => ({ ...state, country: code, region: null });

/**
 * Links `team`, an `operations_team:<id>`, to its Region alone, or else its
 * Country (ADR 0123). An Archived team covers nothing, which is for the
 * caller to see to.
 */
export function teamCoverage(
  team: string,
  relation: "hr_team" | "account_team",
  { country, region }: Place,
): Tuple[] {
  const code = region || country;
  return code ? [{ user: team, relation, object: `coverage:${code}` }] : [];
}

export function modelDsl(): string {
  return fs.readFileSync(
    fileURLToPath(new URL("../model/model.fga", import.meta.url)),
    "utf8",
  );
}
