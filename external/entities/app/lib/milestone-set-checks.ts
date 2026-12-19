import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import {
  isMilestoneRole,
  isMilestoneSetKind,
  isParty,
  milestoneSetKindNames,
  milestoneSetPoolNames,
  milestoneSetPoolOf,
  mostGapDays,
  noParties,
  offCycle,
  partyKinds,
  type MilestoneSetKind,
  type MilestoneSetPool,
  type Parties,
} from "./milestone-sets";
import { wholeNumberUpTo } from "./pay-group-checks";
import { payPeriodAdjectives } from "./pay-groups";

/** The most characters a Milestone set's name holds, once trimmed. */
export const mostMilestoneSetNameCharacters = 100;

/** The most characters a Milestone's name holds, once trimmed. */
export const mostMilestoneNameCharacters = 100;

/**
 * What the Milestone set form says is wrong with a field. The server's
 * schema says the same.
 */
export const milestoneSetMessages = {
  name: "Enter a name",
  shorterName: `Keep the name to ${mostMilestoneSetNameCharacters} characters or fewer`,
  frequency: "Choose a pay frequency",
  kind: "Choose internal or external",
  milestoneName: "Enter a name",
  shorterMilestoneName: `Keep the name to ${mostMilestoneNameCharacters} characters or fewer`,
  days: "Enter a number of days",
  side: "Choose before or after",
  role: "Choose a role",
  roleTaken: "Another milestone already has this role",
  parties: "Choose at least one party",
  accountExternalOnly: "Account is for external milestone sets only",
} as const;

/**
 * Why a Milestone's gap doesn't fit `pool`'s sets: from 0, the same day as
 * its neighbour, to one Pay period's length, or to 31 days in an Off-cycle
 * milestone set.
 */
export function milestoneDaysMessage(pool: MilestoneSetPool) {
  return pool === offCycle
    ? `Enter 0 to ${mostGapDays[pool]} days: no more than ${mostGapDays[pool]} days for an off-cycle`
    : `Enter 0 to ${mostGapDays[pool]} days: no more than one ${payPeriodAdjectives[pool]} pay period`;
}

/** Why a Milestone's name is refused: `holder`, before it, has it. */
export const milestoneNameTaken = (holder: string) =>
  `There’s already a milestone called ${holder}`;

/** Why a Milestone's side doesn't match its place in the list. */
export const milestoneSideMisplaced = (side: "before" | "after") =>
  `Move it ${side} the pay date`;

/**
 * Why a Milestone set's name is refused: `holder` already has it among the
 * sets of its pool, a Pay frequency's or the Off-cycle one, and kind,
 * ignoring case.
 */
export function milestoneSetNameTaken(
  holder: { name: string; archived: boolean },
  pool: MilestoneSetPool,
  kind: MilestoneSetKind,
) {
  const adjective =
    pool === offCycle
      ? milestoneSetPoolNames[pool].toLowerCase()
      : payPeriodAdjectives[pool];
  const article = /^[aeiou]/.test(adjective) ? "an" : "a";
  return `There’s already ${article} ${adjective} ${milestoneSetKindNames[kind].toLowerCase()} milestone set called ${holder.name}${holder.archived ? " (archived)" : ""}`;
}

/** A Milestone's fields on the form, each named for its row's key. */
export const milestoneParts = [
  "name",
  "role",
  "days",
  "side",
  "parties",
] as const;
export type MilestonePart = (typeof milestoneParts)[number];

/**
 * The form field of the Milestone keyed `key`'s `part`, such as
 * `milestones.3.name`. Its Parties submit one field a kind, such as
 * `….legalEntity`, each `on` when ticked, and check as one field,
 * `….parties`.
 */
export const milestoneField = (key: string, part: MilestonePart | string) =>
  `milestones.${key}.${part}`;

/** A Milestone as the form submits it, by its row's key, untrimmed. */
export interface SubmittedMilestone extends Parties {
  key: string;
  side?: string;
  name?: string;
  days?: string;
  role?: string;
}

const milestoneFieldPattern = /^milestones\.([^.]+)\.(\w+)$/;

/**
 * The Milestones `values` holds, in the order the form submitted them: its
 * rows' order, as each row's fields come together.
 */
export function submittedMilestones(
  values: Record<string, string>,
): SubmittedMilestone[] {
  const byKey = new Map<string, SubmittedMilestone>();
  for (const [field, value] of Object.entries(values)) {
    const [, key, part] = milestoneFieldPattern.exec(field) ?? [];
    if (key === undefined || part === undefined) continue;
    let milestone = byKey.get(key);
    if (!milestone) {
      milestone = { key, ...noParties() };
      byKey.set(key, milestone);
    }
    switch (part) {
      case "side":
      case "name":
      case "days":
      case "role":
        milestone[part] = value;
        break;
      default:
        if (isParty(part)) milestone[part] = value === "on";
    }
  }
  return [...byKey.values()];
}

/**
 * The fields the Milestone set form submits `values` with, in order: the
 * set's name, Pay frequency and kind, then each Milestone's but the Pay
 * date's, which has none.
 */
export function milestoneSetFieldsOf(values: Record<string, string>) {
  return [
    "milestoneSetName",
    "frequency",
    "kind",
    ...submittedMilestones(values)
      .filter(({ side }) => side !== "pay-date")
      .flatMap(({ key }) =>
        milestoneParts.map((part) => milestoneField(key, part)),
      ),
  ];
}

/** The most days any pool's gap may be. */
const mostDays = Math.max(...Object.values(mostGapDays));

/**
 * What's wrong with a set's Milestones, by field, for its pool (its Pay
 * frequency, or the Off-cycle pool) and kind, where they're known: each one's side, name, gap, role and
 * Parties, the names unique ignoring case, the Pay date's included, and
 * each role used once. The Pay date has no fields to be wrong. The
 * server's schema and the browser's check both ask this, so they agree.
 */
export function milestoneErrors(
  milestones: readonly SubmittedMilestone[],
  pool: MilestoneSetPool | undefined,
  kind: MilestoneSetKind | undefined,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const messages = milestoneSetMessages;
  const payDate = milestones.findIndex(({ side }) => side === "pay-date");
  // The Pay date's name is taken first, wherever it is.
  const names = new Map<string, string>([["pay date", "Pay date"]]);
  const roles = new Set<string>();
  milestones.forEach((milestone, index) => {
    if (milestone.side === "pay-date") return;
    const field = (part: MilestonePart) => milestoneField(milestone.key, part);

    if (milestone.side !== "before" && milestone.side !== "after") {
      errors[field("side")] = messages.side;
    } else if (payDate >= 0) {
      const placed = index < payDate ? "before" : "after";
      if (milestone.side !== placed) {
        errors[field("side")] = milestoneSideMisplaced(milestone.side);
      }
    }

    const name = milestone.name?.trim() ?? "";
    const holder = names.get(name.toLowerCase());
    if (!name) errors[field("name")] = messages.milestoneName;
    else if (name.length > mostMilestoneNameCharacters) {
      errors[field("name")] = messages.shorterMilestoneName;
    } else if (holder !== undefined) {
      errors[field("name")] = milestoneNameTaken(holder);
    } else names.set(name.toLowerCase(), name);

    if (pool) {
      if (wholeNumberUpTo(milestone.days, mostGapDays[pool], 0) === undefined) {
        errors[field("days")] = milestoneDaysMessage(pool);
      }
    } else if (wholeNumberUpTo(milestone.days, mostDays, 0) === undefined) {
      errors[field("days")] = messages.days;
    }

    const role = milestone.role?.trim() || "none";
    if (role !== "none") {
      if (!isMilestoneRole(role)) errors[field("role")] = messages.role;
      else if (roles.has(role)) errors[field("role")] = messages.roleTaken;
      else roles.add(role);
    }

    if (milestone.account && kind === "internal") {
      errors[field("parties")] = messages.accountExternalOnly;
    } else if (!partyKinds.some((party) => milestone[party])) {
      errors[field("parties")] = messages.parties;
    }
  });
  return errors;
}

/**
 * What's wrong with the Milestone set form's input, in the browser, before
 * it's sent: the same as the server's `milestoneSetInput` says, which stays
 * the authority.
 */
export function checkMilestoneSet(
  values: Record<string, string>,
): FieldErrors<string> {
  const errors: FieldErrors<string> = {};
  const messages = milestoneSetMessages;
  const name = values.milestoneSetName?.trim() ?? "";
  if (!name) errors.milestoneSetName = messages.name;
  else if (name.length > mostMilestoneSetNameCharacters) {
    errors.milestoneSetName = messages.shorterName;
  }
  const pool = milestoneSetPoolOf(values.frequency);
  if (!pool) errors.frequency = messages.frequency;
  const kind = isMilestoneSetKind(values.kind) ? values.kind : undefined;
  if (!kind) errors.kind = messages.kind;
  return {
    ...errors,
    ...milestoneErrors(submittedMilestones(values), pool, kind),
  };
}
