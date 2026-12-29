import type { OperationsTeam } from "../app/lib/operations-teams.ts";

/** A seeded Operations team: open, so it has no `archived`. */
export type SeededOperationsTeam = Omit<OperationsTeam, "archived">;

/**
 * Entities' 4 seeded Operations teams, with fixed ULIDs, all Payroll teams, none Archived: two
 * in GB, one of them in Scotland, one in NL and one in PT.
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
];
