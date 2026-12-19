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

/** The set's own fields, as the form sends them. */
const milestoneSetFieldsInput = z.looseObject({
  milestoneSetName: z
    .string({ error: messages.name })
    .trim()
    .min(1, messages.name)
    .max(mostMilestoneSetNameCharacters, messages.shorterName),
  frequency: z.enum(milestoneSetPools, { error: messages.frequency }),
  kind: z.enum(milestoneSetKinds, { error: messages.kind }),
});

/**
 * What an Administrator submits for a Milestone set, as the Milestone set
 * form sends it, trimmed: its name, as `milestoneSetName`, its pool, as
 * `frequency` (a Pay frequency, or `off-cycle` for an Off-cycle milestone
 * set, which has none), its kind, and its Milestones, in the order sent, each as
 * `milestones.<key>.<field>` (`milestoneField`). Edit sends no frequency or
 * kind, so its action adds the set's own. Exactly one Milestone is the Pay
 * date, which is always as `payDateMilestone` has it, whatever's sent for
 * it. Each other's side matches its place, its name is unique ignoring
 * case, its gap runs from 0 to one Pay period's length for the frequency,
 * or to 31 days in the Off-cycle pool,
 * its role, if any, is used once, and it has a Party, Account only on an
 * External set (`milestoneErrors`, which the browser's check shares). The
 * action is the authority: it parses with this and returns its field
 * errors (`milestoneSetErrors`), each at its form field. Server only, so
 * the browser gets no zod.
 */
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
          message: "A milestone set has one pay date",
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

/** A role as sent: none for `none` or nothing. */
function roleOf(sent: string | undefined) {
  const role = sent?.trim() || "none";
  return role === "none" ? null : (role as MilestoneRole);
}

/**
 * A Milestone set's fields, parsed: its name, Pay frequency (`null` for an
 * Off-cycle milestone set), kind and
 * Milestones, in order, the Pay date among them: what adding one takes,
 * and saving one its name and Milestones.
 */
export interface MilestoneSetInput {
  name: string;
  frequency: PayFrequency | null;
  kind: MilestoneSetKind;
  milestones: Milestone[];
}

/** The schema's errors for `values`, each at its form field. */
export function milestoneSetErrors(
  error: z.ZodError,
  values: Record<string, string>,
) {
  return fieldErrors(error, milestoneSetFieldsOf(values));
}
