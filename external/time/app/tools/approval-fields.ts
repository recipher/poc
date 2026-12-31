import { approversText } from "@poc/fga/approvers";
import { z } from "zod";

import { currentStepOf, type RequestSteps } from "../lib/approval-steps.ts";
import { listOf, shortName } from "./lists.ts";

/**
 * Where a request that waits has got to (ADR 0126): who its current
 * Approval step waits for, by role and never by name, and who has approved
 * it so far. An override is one without its reason, which is in Time.
 */
export const approvalFields = {
  waitsForText: z
    .string()
    .optional()
    .describe(
      "Only on a request still Requested: the roles it waits for now, any one of whom may decide it. Never who they are.",
    ),
  approvedBy: listOf(
    z.object({
      name: z.string(),
      override: z
        .literal(true)
        .optional()
        .describe("An Administrator's override of a step."),
    }),
  )
    .optional()
    .describe(
      "Only on a request still Requested that has passed a step: who has approved it so far, in order. Any that `total` counts and `items` leaves out are at its link.",
    ),
};

/** For a Tool that gives `approvedBy`, whether or not it gives the roles. */
export const approvedByRule =
  "`approvedBy` is who has approved an earlier step of a request, by name: it isn't Approved until every step is. One marked `override` is an Administrator's Approval override: say that it was one, and that the reason is at the request's link, as it isn't returned.";

export const approvalRule = `A request still Requested says who it waits for in \`waitsForText\`, by role alone: say so, and never guess who they are. ${approvedByRule}`;

interface WhereItIs {
  waitsForText?: string;
  approvedBy?: { total: number; items: { name: string; override?: true }[] };
}

/** `approval` as {@link approvalFields}: nothing for what doesn't wait. */
export function approvalFieldsOf(
  approval: RequestSteps | undefined,
): WhereItIs {
  const step = approval && currentStepOf(approval);
  if (!step) return {};
  const { passes } = approval;
  return {
    waitsForText: approversText(step.approvers),
    ...(passes.length > 0 && {
      approvedBy: {
        total: passes.length,
        items: passes.map(({ by, overrode }) => ({
          name: shortName(by.name),
          ...(overrode && { override: true as const }),
        })),
      },
    }),
  };
}

/** On a request an Approver may be shown while it waits for another. */
export const canDecideField = {
  canDecide: z
    .boolean()
    .optional()
    .describe(
      "Only on a request still Requested: whether the User could decide it now.",
    ),
};

/** `request` as {@link approvalFields} and {@link canDecideField}. */
export const decidingFieldsOf = (
  request: { approval: RequestSteps; canDecide: boolean } | undefined,
): WhereItIs & { canDecide?: boolean } =>
  request
    ? { ...approvalFieldsOf(request.approval), canDecide: request.canDecide }
    : {};

export const canDecideRule =
  "`canDecide` says whether the User could decide a request now. Where it's false it waits for someone else, or they approved an earlier step: say who it waits for, and never tell them it's theirs to decide or offer it to them to. No Tool overrides a step: an Administrator does that in Time, at the request's link.";
