// Entities doesn't run in this suite, so its HR and Account teams are these,
// their tuples written to the `e2e` store as its tuple outbox writes them
// (`external/entities/app/data/entities-tuples.server.ts`, ADR 0123).

import { teamCoverage, type Tuple, userObject } from "@poc/fga";

import { users } from "../stub/config.ts";
import { write } from "./fga.ts";

const covering = {
  hr: { link: "hr_team", member: "hr_team_member", apps: ["app:worker"] },
  account: {
    link: "account_team",
    member: "account_team_member",
    apps: ["app:account", "app:entities"],
  },
} as const;

export interface CoveringTeam {
  id: string;
  kind: keyof typeof covering;
  country: string;
  region?: string;
  /** Each in no other team that a test Archives. */
  members: string[];
}

/** Written by global setup, and never changed by a spec. */
const seededTeams: CoveringTeam[] = [
  {
    id: "01M9E2E000000000000000TM01",
    kind: "account",
    country: "GB",
    members: [users.adam.email],
  },
  {
    id: "01M9E2E000000000000000TM02",
    kind: "account",
    country: "AU",
    members: [users.adam.email],
  },
  {
    id: "01M9E2E000000000000000TM04",
    kind: "hr",
    country: "GB",
    members: [users.helen.email],
  },
  {
    id: "01M9E2E000000000000000TM05",
    kind: "hr",
    country: "DE",
    members: [users.helen.email],
  },
];

function tuplesOf(team: CoveringTeam) {
  const { link, member, apps } = covering[team.kind];
  const object = `operations_team:${team.id}`;
  const members = team.members.map(userObject);
  return {
    membership: members.map((user): Tuple => ({
      user,
      relation: "member",
      object,
    })),
    access: [
      ...teamCoverage(object, link, team),
      ...members.flatMap((user) =>
        apps.map((app): Tuple => ({ user, relation: member, object: app })),
      ),
    ],
  };
}

/** Adds `team`, or restores it. */
export function openTeam(team: CoveringTeam) {
  const { membership, access } = tuplesOf(team);
  return write([...membership, ...access], []);
}

export const archiveTeam = (team: CoveringTeam) =>
  write([], tuplesOf(team).access);

export async function seedTeams() {
  for (const team of seededTeams) await openTeam(team);
}
