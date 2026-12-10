import type { PayFrequency } from "./pay-groups";

/**
 * A Milestone set's kinds: an Internal milestone set, for the Pay groups of
 * Internal Legal Entities, or an External one, for those of Legal Entities
 * that belong to an Account.
 */
export const milestoneSetKinds = ["internal", "external"] as const;
export type MilestoneSetKind = (typeof milestoneSetKinds)[number];

/** Each kind as the screens say it. */
export const milestoneSetKindNames: Record<MilestoneSetKind, string> = {
  internal: "Internal",
  external: "External",
};

/** Whether `value` is a Milestone set's kind. */
export const isMilestoneSetKind = (value: unknown): value is MilestoneSetKind =>
  milestoneSetKinds.includes(value as MilestoneSetKind);

/**
 * Where a Milestone sits: before the Pay date, the Pay date itself, or
 * after it (ADR 0051).
 */
export const milestoneSides = ["before", "pay-date", "after"] as const;
export type MilestoneSide = (typeof milestoneSides)[number];

/**
 * The Milestone roles, a fixed list, in the order the screens offer them:
 * what a Milestone means to work beyond its Pay period. Provisional: adding
 * one is additive, but removing or renaming one needs expand and contract,
 * since stored versions use it.
 */
export const milestoneRoles = [
  "input-cutoff",
  "payroll-approval",
  "funding-due",
  "payslips-issued",
  "tax-filing",
  "pension-submission",
  "journal-posted",
] as const;
export type MilestoneRole = (typeof milestoneRoles)[number];

/** Each Milestone role as the screens say it. */
export const milestoneRoleNames: Record<MilestoneRole, string> = {
  "input-cutoff": "Input cutoff",
  "payroll-approval": "Payroll approval",
  "funding-due": "Funding due",
  "payslips-issued": "Payslips issued",
  "tax-filing": "Tax filing",
  "pension-submission": "Pension submission",
  "journal-posted": "Journal posted",
};

/** Whether `value` is a Milestone role. */
export const isMilestoneRole = (value: unknown): value is MilestoneRole =>
  milestoneRoles.includes(value as MilestoneRole);

/**
 * A Milestone's Parties, those whose Countries decide its working days:
 * the Legal Entity, its Account (on External milestone sets only) and its
 * Payroll provider. At least one.
 */
export interface Parties {
  legalEntity: boolean;
  account: boolean;
  payrollProvider: boolean;
}

/** The Parties, in the order the screens list them, with their names. */
export const partyNames: Record<keyof Parties, string> = {
  legalEntity: "Legal entity",
  account: "Account",
  payrollProvider: "Payroll provider",
};

/**
 * One Milestone of a version: its name, unique within it; its side; its gap
 * in calendar days to its neighbour on the Pay date's side; its role, if it
 * plays one; and its Parties.
 */
export interface Milestone extends Parties {
  name: string;
  side: MilestoneSide;
  days: number;
  role: MilestoneRole | null;
}

/** The Pay date, as every version has it: a Milestone itself. */
export const payDateMilestone: Milestone = {
  name: "Pay date",
  side: "pay-date",
  days: 0,
  role: null,
  legalEntity: true,
  account: false,
  payrollProvider: false,
};

/**
 * A Milestone set as the list shows it: its name, Pay frequency, kind,
 * whether it's its frequency and kind's default, whether it's Archived, and
 * its latest Milestone set version's number.
 */
export interface MilestoneSet {
  id: string;
  name: string;
  frequency: PayFrequency;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
  latestVersion: number;
}

/** A Milestone set version: its number and its Milestones, in order. */
export interface MilestoneSetVersion {
  number: number;
  milestones: Milestone[];
}

/** A Milestone set with its latest version, as its page shows it. */
export interface MilestoneSetWithVersion extends MilestoneSet {
  version: MilestoneSetVersion;
}

/** A Milestone's Parties as the screens list them: "Legal entity, Account". */
export const partiesInWords = (parties: Parties) =>
  (Object.keys(partyNames) as (keyof Parties)[])
    .filter((party) => parties[party])
    .map((party) => partyNames[party])
    .join(", ");

/**
 * A Milestone's gap in words, toward `neighbour`, the name of the Milestone
 * on its Pay date's side: "3 days before Approval", "On the same day as Pay
 * date", "1 day after Payslips issued". The Pay date has no gap.
 */
export function gapInWords(
  { side, days }: Pick<Milestone, "side" | "days">,
  neighbour: string,
): string | undefined {
  if (side === "pay-date") return undefined;
  if (days === 0) return `On the same day as ${neighbour}`;
  return `${days} ${days === 1 ? "day" : "days"} ${side} ${neighbour}`;
}

/**
 * Each of a version's Milestones, in order, with its gap in words: a
 * Milestone before the Pay date counts toward the next, one after it from
 * the one before.
 */
export function milestonesWithGaps(milestones: Milestone[]) {
  return milestones.map((milestone, index) => {
    const neighbour =
      milestone.side === "before"
        ? milestones[index + 1]
        : milestones[index - 1];
    return {
      ...milestone,
      gap: neighbour && gapInWords(milestone, neighbour.name),
    };
  });
}
