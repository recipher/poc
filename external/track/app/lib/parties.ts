export type PartyKind =
  "account" | "legalEntity" | "payrollProvider" | "operationsTeam";

/** The kinds of Party Track shows, in the order it shows them. */
const partyKinds: readonly PartyKind[] = [
  "account",
  "legalEntity",
  "payrollProvider",
  "operationsTeam",
];

const partyKindLabels: Record<PartyKind, string> = {
  account: "Account",
  legalEntity: "Legal Entity",
  payrollProvider: "Payroll provider",
  operationsTeam: "Operations team",
};

/** A Party to a Milestone, as pages show it. */
export interface Party {
  kind: PartyKind;
  /** Its name, or its kind while no Copy names it. */
  name: string;
}

/** What a Pay run's Copies name each kind of Party, `null` where none does. */
export type PartyNames = Record<PartyKind, string | null>;

/**
 * The Parties of a Milestone, given the kinds `held` for it, in the order
 * pages show them, leaving out any kind Track doesn't know. `null` when
 * Track doesn't know the Milestone's Parties.
 */
export const partiesOf = (
  held: readonly string[] | null,
  names: PartyNames,
): Party[] | null =>
  held &&
  partyKinds
    .filter((kind) => held.includes(kind))
    .map((kind) => ({ kind, name: names[kind] ?? partyKindLabels[kind] }));
