// The model's names (ADR 0033): its one platform, the gated Apps, a User's
// object, the fixed tuples written with the model, and the links by which HR
// and Account teams cover records (ADR 0123).

import fs from "node:fs";
import { fileURLToPath } from "node:url";

/** A relationship tuple: `user` is `relation` of `object`. */
export interface Tuple {
  user: string;
  relation: string;
  object: string;
}

/** The one platform, which every record and gated App links to. */
export const platform = "platform:poc";

/**
 * The relation on an `account` that lets a User see its Legal Entities in
 * Entities, read-only, and so their Pay runs in Track (ADRs 0062, 0065): an
 * Account's Owner and Payroll managers hold it. On a `payroll_provider`, it
 * lets its members see the Legal Entities it runs payroll for, in Entities
 * alone (ADR 0110).
 */
export const canViewLegalEntities = "can_view_legal_entities";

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

/**
 * Whatever FGA gates the viewing of, `can_view` on `app:<slug>`: the gated
 * Apps and Unmigrated Applications. What `visibleApps()` answers with.
 */
export type Gated = GatedApp | GatedUnmigratedApplication;

/** Every slug FGA gates the viewing of, in the order `visibleApps()` answers. */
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
 * Administrators view the App (ADR 0093). Files has its `platform` alone here:
 * Entities writes the rest of who views it, a tuple for each member of an
 * Operations team or a Payroll provider (ADRs 0109, 0110).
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

/** `userObject`, or `undefined` for an email FGA can't know. */
export function knownUserObject(email: string): string | undefined {
  try {
    return userObject(email);
  } catch {
    return undefined;
  }
}

/** The tuple that makes the User with `email` an Administrator. */
export function administratorTuple(email: string): Tuple {
  return {
    user: userObject(email),
    relation: "administrator",
    object: platform,
  };
}

/** Every User at once, where the model lets a relation hold them all. */
export const everyUser = "user:*";

/**
 * The tuple that lets `user`, a User's object or {@link everyUser}, use
 * External agents (ADR 0102). A script alone writes it.
 */
export function externalAgentTuple(user: string): Tuple {
  return { user, relation: "external_agent_user", object: platform };
}

/**
 * Where a record or an Operations team is, by the codes its App keeps: `GB`,
 * and `GB-SCT` if it has a Region.
 */
export interface Place {
  country?: string | null;
  region?: string | null;
}

/**
 * The tuples that let HR and Account teams cover `object`, a `worker:<id>`
 * or `account:<id>`, in `place` (ADR 0123): one for its Country and one for
 * any Region. None without a Country, as in an outbox row's state from
 * before states named one.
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
 * The one tuple that makes `team`, an `operations_team:<id>`, cover the
 * records in `place`, as an HR team or an Account team (ADR 0123): its
 * Region's if it has one, or else its Country's. None without either. An
 * Archived team has none, which is for the caller to see to.
 */
export function teamCoverage(
  team: string,
  relation: "hr_team" | "account_team",
  { country, region }: Place,
): Tuple[] {
  const code = region || country;
  return code ? [{ user: team, relation, object: `coverage:${code}` }] : [];
}

/** The model's DSL, from `model/model.fga`. */
export function modelDsl(): string {
  return fs.readFileSync(
    fileURLToPath(new URL("../model/model.fga", import.meta.url)),
    "utf8",
  );
}
