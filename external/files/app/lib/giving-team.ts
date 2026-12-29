// Giving a Transfer an Operations team: what its page asks and is told.
import { z } from "zod";

export const giveTeamSchema = z.object({
  operationsTeamId: z.string().min(1),
});

/** Why a Transfer wasn't given to a team, and what to say. */
export const giveTeamRefusals = {
  notPermitted: "Only an Administrator can give a transfer to a team.",
  teamArchived: "Choose an operations team that isn’t archived.",
  notPayrollTeam: "Only a payroll team can be given a transfer. Choose one.",
  hasLegalEntity:
    "This transfer is about a legal entity, so it stays with that one’s operations team.",
} as const;

export type GiveTeamRefusal = keyof typeof giveTeamRefusals;

/** What the page's action answers: why not, if it didn't. */
export interface GiveTeamAnswer {
  failure?: GiveTeamRefusal;
}
