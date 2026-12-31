import { z } from "zod";

export const giveTeamSchema = z.object({
  operationsTeamId: z.string().min(1),
});

export const giveTeamRefusals = {
  notPermitted: "Only an Administrator can give a Transfer to a team.",
  teamArchived: "Choose an Operations team that isn’t Archived.",
  notPayrollTeam: "Only a Payroll team can be given a Transfer. Choose one.",
  hasLegalEntity:
    "This Transfer is about a Legal Entity, so it stays with that one’s Operations team.",
} as const;

export type GiveTeamRefusal = keyof typeof giveTeamRefusals;

export interface GiveTeamAnswer {
  failure?: GiveTeamRefusal;
}
