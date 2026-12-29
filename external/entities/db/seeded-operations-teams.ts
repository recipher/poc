import type { OperationsTeam } from "../app/lib/operations-teams.ts";

/** The domain of every seeded member, one of our own on every stage. */
export const seededMemberDomain = "recipher.co.uk";

/** A seeded Operations team: open, so it has no `archived`. */
export type SeededOperationsTeam = Omit<OperationsTeam, "archived"> & {
  /** Its members' emails, at `seededMemberDomain`, given only once. */
  members?: string[];
};

/**
 * Entities' 6 seeded Operations teams, with fixed ULIDs, none Archived: four
 * Payroll teams, two in GB, one of them in Scotland, one in NL and one in PT,
 * and an HR team and an Account team in GB, each with a member, who owns
 * nothing seeded. Between them those cover GB's seeded Workers and Accounts,
 * a handful: nobody may cover 1,000, the local cap on a list (ADR 0123).
 */
export const seededOperationsTeams: SeededOperationsTeam[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM001",
    name: "UK Payroll Team",
    kind: "payroll",
    country: "GB",
    region: null,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
    name: "Scotland Payroll Team",
    kind: "payroll",
    country: "GB",
    region: "GB-SCT",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM003",
    name: "Netherlands Payroll Team",
    kind: "payroll",
    country: "NL",
    region: null,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM004",
    name: "Portugal Payroll Team",
    kind: "payroll",
    country: "PT",
    region: null,
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM005",
    name: "UK HR Team",
    kind: "hr",
    country: "GB",
    region: null,
    members: ["helenward@recipher.co.uk"],
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9TM006",
    name: "UK Account Team",
    kind: "account",
    country: "GB",
    region: null,
    members: ["adamfrost@recipher.co.uk"],
  },
];
