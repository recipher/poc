import type { Author } from "@poc/db";

import {
  payFrequencies,
  payFrequencyNames,
  payPeriodDays,
  type PayFrequency,
} from "./pay-groups";

export const milestoneSetKinds = ["internal", "external"] as const;
export type MilestoneSetKind = (typeof milestoneSetKinds)[number];

export const milestoneSetKindNames: Record<MilestoneSetKind, string> = {
  internal: "Internal",
  external: "External",
};

export const isMilestoneSetKind = (value: unknown): value is MilestoneSetKind =>
  milestoneSetKinds.includes(value as MilestoneSetKind);

export const offCycle = "off-cycle";

export type MilestoneSetPool = PayFrequency | typeof offCycle;

export const milestoneSetPools = [
  ...payFrequencies,
  offCycle,
] as const satisfies readonly MilestoneSetPool[];

export const milestoneSetPoolNames: Record<MilestoneSetPool, string> = {
  ...payFrequencyNames,
  [offCycle]: "Off-cycle",
};

export const milestoneSetPoolOf = (value: unknown) =>
  milestoneSetPools.find((pool) => pool === value);

export const poolOf = (frequency: PayFrequency | null): MilestoneSetPool =>
  frequency ?? offCycle;

export const frequencyOfPool = (pool: MilestoneSetPool): PayFrequency | null =>
  pool === offCycle ? null : pool;

export const mostGapDays: Record<MilestoneSetPool, number> = {
  ...payPeriodDays,
  [offCycle]: 31,
};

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

export const milestoneRoleNames: Record<MilestoneRole, string> = {
  "input-cutoff": "Input cutoff",
  "payroll-approval": "Payroll approval",
  "funding-due": "Funding due",
  "payslips-issued": "Payslips issued",
  "tax-filing": "Tax filing",
  "pension-submission": "Pension submission",
  "journal-posted": "Journal posted",
};

export const isMilestoneRole = (value: unknown): value is MilestoneRole =>
  milestoneRoles.includes(value as MilestoneRole);

export const partyKinds = [
  "legalEntity",
  "account",
  "payrollProvider",
  "operationsTeam",
] as const;

export type Party = (typeof partyKinds)[number];

export const isParty = (value: unknown): value is Party =>
  partyKinds.includes(value as Party);

export type Parties = Record<Party, boolean>;

export const noParties = (): Parties =>
  Object.fromEntries(partyKinds.map((party) => [party, false])) as Parties;

export const partiesOf = (parties: Parties): Parties =>
  Object.fromEntries(
    partyKinds.map((party) => [party, parties[party]]),
  ) as Parties;

export const partyNames: Record<Party, string> = {
  legalEntity: "Legal entity",
  account: "Account",
  payrollProvider: "Payroll provider",
  operationsTeam: "Operations team",
};

export interface Milestone extends Parties {
  name: string;
  side: MilestoneSide;
  days: number;
  role: MilestoneRole | null;
}

export const payDateMilestone: Milestone = {
  name: "Pay date",
  side: "pay-date",
  days: 0,
  role: null,
  ...noParties(),
  legalEntity: true,
};

export interface MilestoneSet {
  id: string;
  name: string;
  frequency: PayFrequency | null;
  kind: MilestoneSetKind;
  isDefault: boolean;
  archived: boolean;
  latestVersion: number;
}

export interface MilestoneSetVersion {
  number: number;
  milestones: Milestone[];
}

export interface MilestoneSetVersionMade {
  number: number;
  madeAt: Date;
  madeBy: Author;
  revertedFrom: number | null;
}

export interface MilestoneSetWithOneVersion {
  milestoneSet: MilestoneSet;
  version: MilestoneSetVersion & MilestoneSetVersionMade;
}

export interface MilestoneSetWithVersion extends MilestoneSet {
  version: MilestoneSetVersion;
}

export const partyNameOf = (party: Party, operationsTeamName?: string) =>
  (party === "operationsTeam" && operationsTeamName) || partyNames[party];

export const partiesInWords = (parties: Parties) =>
  partyKinds
    .filter((party) => parties[party])
    .map((party) => partyNames[party])
    .join(", ");

export function gapInWords(
  { side, days }: Pick<Milestone, "side" | "days">,
  neighbour: string,
): string | undefined {
  if (side === "pay-date") return undefined;
  if (days === 0) return `On the same day as ${neighbour}`;
  return `${days} ${days === 1 ? "day" : "days"} ${side} ${neighbour}`;
}

/**
 * Each of a version's Milestones, in order, with the name of its
 * neighbour on the Pay date's side: the next before the Pay date, the one
 * before it after the Pay date. The Pay date has none.
 */
function milestonesWithNeighbours(milestones: readonly Milestone[]) {
  return milestones.map((milestone, index) => {
    const neighbour =
      milestone.side === "before"
        ? milestones[index + 1]
        : milestone.side === "after"
          ? milestones[index - 1]
          : undefined;
    return { ...milestone, neighbour: neighbour?.name };
  });
}

/**
 * Each of a version's Milestones, in order, with its gap in words: a
 * Milestone before the Pay date counts toward the next, one after it from
 * the one before. A Milestone an Edited Change records
 * (`RecordedMilestone`) counts toward the neighbour it names, as the
 * Change holds only some of its version's.
 */
export function milestonesWithGaps(
  milestones: readonly (Milestone & { neighbour?: string })[],
) {
  const found = milestonesWithNeighbours(milestones);
  return milestones.map((milestone, index) => {
    const neighbour = milestone.neighbour ?? found[index]!.neighbour;
    return {
      ...milestone,
      gap:
        neighbour === undefined ? undefined : gapInWords(milestone, neighbour),
    };
  });
}

/**
 * A Milestone as an Edited Change records it: with `neighbour`, the name of
 * the Milestone on its Pay date's side in its version, as its gap counts to
 * it, since the Change holds only some of the version's Milestones.
 */
export interface RecordedMilestone extends Milestone {
  neighbour: string;
}

/** A Milestone's own fields, in order, without anything else it holds. */
const fieldsOf = (milestone: Milestone): Milestone => ({
  name: milestone.name,
  side: milestone.side,
  days: milestone.days,
  role: milestone.role,
  ...partiesOf(milestone),
});

/** Whether `before` and `after` are the same Milestones, in the same order. */
export function sameMilestones(
  before: readonly Milestone[],
  after: readonly Milestone[],
) {
  return (
    JSON.stringify(before.map(fieldsOf)) === JSON.stringify(after.map(fieldsOf))
  );
}

/**
 * The longest run of `before`'s items that `after` keeps in the same
 * order: the items that didn't move.
 */
function keptInOrder(before: readonly string[], after: readonly string[]) {
  // lengths[i][j]: the longest common run of before[i..] and after[j..].
  const lengths = Array.from({ length: before.length + 1 }, () =>
    Array<number>(after.length + 1).fill(0),
  );
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i]![j] =
        before[i] === after[j]
          ? lengths[i + 1]![j + 1]! + 1
          : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const kept = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      kept.add(before[i]!);
      i++;
      j++;
    } else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i++;
    else j++;
  }
  return kept;
}

/**
 * What changed between two versions' Milestones, as an Edited Change
 * records it: in `before`, the Milestones removed, moved or changed, as
 * they were, and in `after`, those added, moved or changed, as they are,
 * each in its version's order with its `neighbour` there. A Milestone is
 * the same one by its name, ignoring case. One is moved when it falls out
 * of the longest run of the others the two versions keep in order, so the
 * Milestones it moved past aren't; the Pay date never moves, and one that
 * crosses it changes side.
 */
export function compareMilestones(
  before: readonly Milestone[],
  after: readonly Milestone[],
): { before: RecordedMilestone[]; after: RecordedMilestone[] } {
  const keyOf = ({ name }: Milestone) => name.toLowerCase();
  const beforeByKey = new Map(before.map((each) => [keyOf(each), each]));
  const afterByKey = new Map(after.map((each) => [keyOf(each), each]));
  const shared = (
    milestones: readonly Milestone[],
    other: Map<string, Milestone>,
  ) =>
    milestones
      .filter((each) => each.side !== "pay-date" && other.has(keyOf(each)))
      .map(keyOf);
  const kept = keptInOrder(
    shared(before, afterByKey),
    shared(after, beforeByKey),
  );
  const recorded = (
    milestones: readonly Milestone[],
    other: Map<string, Milestone>,
  ) =>
    milestonesWithNeighbours(milestones)
      .filter(({ neighbour, ...milestone }) => {
        if (neighbour === undefined) return false;
        const counterpart = other.get(keyOf(milestone));
        return (
          !counterpart ||
          !kept.has(keyOf(milestone)) ||
          !sameMilestones([milestone], [counterpart])
        );
      })
      .map(({ neighbour, ...milestone }): RecordedMilestone => ({
        ...fieldsOf(milestone),
        neighbour: neighbour!,
      }));
  return {
    before: recorded(before, afterByKey),
    after: recorded(after, beforeByKey),
  };
}
