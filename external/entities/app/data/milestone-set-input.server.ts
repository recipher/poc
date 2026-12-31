import { z } from "zod";

import {
  milestoneErrors,
  milestoneSetFieldsOf,
  milestoneSetMessages as messages,
  mostMilestoneSetNameCharacters,
  submittedMilestones,
} from "../lib/milestone-set-checks";
import {
  frequencyOfPool,
  milestoneSetKinds,
  milestoneSetPoolOf,
  milestoneSetPools,
  partiesOf,
  payDateMilestone,
  type Milestone,
  type MilestoneRole,
  type MilestoneSetKind,
} from "../lib/milestone-sets";
import { wholeNumberUpTo } from "../lib/pay-group-checks";
import type { PayFrequency } from "../lib/pay-groups";
import { fieldErrors } from "./legal-entity-input.server";

const milestoneSetFieldsInput = z.looseObject({
  milestoneSetName: z
    .string({ error: messages.name })
    .trim()
    .min(1, messages.name)
    .max(mostMilestoneSetNameCharacters, messages.shorterName),
  frequency: z.enum(milestoneSetPools, { error: messages.frequency }),
  kind: z.enum(milestoneSetKinds, { error: messages.kind }),
});

export const milestoneSetInput = milestoneSetFieldsInput
  .superRefine(
    (fields, ctx) => {
      // Run even when a field is wrong, so every error shows at once.
      const values = fields as Record<string, string>;
      const milestones = submittedMilestones(values);
      const payDates = milestones.filter(({ side }) => side === "pay-date");
      if (payDates.length !== 1) {
        ctx.addIssue({
          code: "custom",
          path: ["milestones"],
          message: "A Milestone set has one Pay date",
        });
      }
      const pool = milestoneSetPoolOf(values.frequency);
      const kind = milestoneSetKinds.find((each) => each === values.kind);
      for (const [field, message] of Object.entries(
        milestoneErrors(milestones, pool, kind),
      )) {
        ctx.addIssue({ code: "custom", path: [field], message });
      }
    },
    { when: () => true },
  )
  .transform((fields): MilestoneSetInput => ({
    name: fields.milestoneSetName,
    frequency: frequencyOfPool(fields.frequency),
    kind: fields.kind,
    // Valid by now, so this only reads them.
    milestones: submittedMilestones(fields as Record<string, string>).map(
      (milestone) =>
        milestone.side === "pay-date"
          ? payDateMilestone
          : {
              name: milestone.name!.trim(),
              side: milestone.side as "before" | "after",
              days: wholeNumberUpTo(
                milestone.days,
                Number.MAX_SAFE_INTEGER,
                0,
              )!,
              role: roleOf(milestone.role),
              ...partiesOf(milestone),
            },
    ),
  }));

function roleOf(sent: string | undefined) {
  const role = sent?.trim() || "none";
  return role === "none" ? null : (role as MilestoneRole);
}

export interface MilestoneSetInput {
  name: string;
  frequency: PayFrequency | null;
  kind: MilestoneSetKind;
  milestones: Milestone[];
}

export function milestoneSetErrors(
  error: z.ZodError,
  values: Record<string, string>,
) {
  return fieldErrors(error, milestoneSetFieldsOf(values));
}
