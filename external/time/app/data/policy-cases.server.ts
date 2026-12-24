/**
 * What an Administrator submits for what an Occasion is given (ADR 0103):
 * one amount, or a list of Cases, each sent as the fields of one amount, so
 * one reading and one set of refusals serve both.
 */
import { z } from "zod";

import { caseField, isSameCase } from "../lib/cases.ts";
import { type DeadlineKind, deadlineKinds } from "../lib/deadlines.ts";
import {
  mostBlocksLimit,
  mostCaseNameCharacters,
  mostCases,
  mostWindowClose,
  type OccasionAmount,
  policyMessages as messages,
  type Unit,
  windowCloseUnits,
  type WindowCloseUnit,
} from "../lib/policies.ts";
import {
  amountMessage,
  isAmount,
  minutesTyped,
  ticked,
  typedNumber,
  wholeIn,
} from "./policy-amounts.server.ts";

/** The fields of what an Occasion is given, as a form sends them. */
export const occasionAmountFields = {
  noFixedAmount: ticked,
  occasionAllowance: typedNumber,
  occasionAllowanceMinutes: typedNumber,
  deadlineBy: z
    .enum(["none", ...deadlineKinds], { error: messages.deadlineBy })
    .optional(),
  deadlineCount: typedNumber,
  deadlineUnit: z
    .enum(windowCloseUnits, { error: messages.deadlineUnit })
    .optional(),
  blocksLimited: ticked,
  mostBlocks: typedNumber,
};

/** Those fields, once read. */
interface AmountSent {
  noFixedAmount: boolean;
  occasionAllowance?: number | undefined;
  occasionAllowanceMinutes?: number | undefined;
  deadlineBy?: DeadlineKind | "none" | undefined;
  deadlineCount?: number | undefined;
  deadlineUnit?: WindowCloseUnit | undefined;
  blocksLimited: boolean;
  mostBlocks?: number | undefined;
}

/** Most Blocks that aren't a whole number of them, said to `issue`. */
export function blocksIssue(
  input: Pick<AmountSent, "blocksLimited" | "mostBlocks">,
  issue: (field: "mostBlocks", message: string) => void,
) {
  if (input.blocksLimited && !wholeIn(input.mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
}

/** Whether the form gives a Deadline: none sent is none. */
const hasDeadline = <Sent extends Pick<AmountSent, "deadlineBy">>(
  input: Sent,
): input is Sent & { deadlineBy: DeadlineKind } =>
  input.deadlineBy !== undefined && input.deadlineBy !== "none";

/** The Allowance sent, in `unit`: in hours, its hours and minutes together. */
const allowanceSent = (
  { occasionAllowance, occasionAllowanceMinutes }: AmountSent,
  unit: Unit | undefined,
) =>
  unit === "hours"
    ? minutesTyped(occasionAllowance, occasionAllowanceMinutes)
    : occasionAllowance;

/**
 * What's wrong with what an Occasion is given, in `unit`, each said to
 * `issue`: its Allowance, unless it has no fixed amount, its Deadline, at
 * most 18 years, and its most Blocks, where it has them.
 */
export function occasionAmountIssues(
  input: AmountSent,
  unit: Unit | undefined,
  issue: (
    field:
      "occasionAllowance" | "deadlineCount" | "deadlineUnit" | "mostBlocks",
    message: string,
  ) => void,
) {
  if (!input.noFixedAmount && !isAmount(allowanceSent(input, unit), unit)) {
    issue("occasionAllowance", amountMessage(unit));
  }
  if (hasDeadline(input)) {
    const { deadlineUnit } = input;
    if (deadlineUnit === undefined) {
      issue("deadlineUnit", messages.deadlineUnit);
    } else if (
      !wholeIn(input.deadlineCount, 1, mostWindowClose[deadlineUnit])
    ) {
      issue("deadlineCount", messages.deadlineCount);
    }
  }
  blocksIssue(input, issue);
}

/** What `input`, with nothing wrong in it, gives for an Occasion, in `unit`. */
export const occasionAmountOf = (
  input: AmountSent,
  unit: Unit | undefined,
): OccasionAmount => ({
  allowance: input.noFixedAmount ? null : allowanceSent(input, unit)!,
  deadline: hasDeadline(input)
    ? {
        by: input.deadlineBy,
        count: input.deadlineCount!,
        unit: input.deadlineUnit!,
      }
    : null,
  mostBlocks: input.blocksLimited ? input.mostBlocks! : null,
});

const caseInput = z.object({
  name: z.string().trim(),
  ...occasionAmountFields,
});

/** A Case as a form sends it, its name trimmed. */
export type CaseSent = z.infer<typeof caseInput>;

/**
 * The Cases a form sends, as JSON in `cases` (`casesValues`): none when it
 * sends none, or `undefined` when they aren't a list of Cases, whatever's
 * typed in each, which `casesIssues` judges.
 */
export function casesSent(values: unknown): CaseSent[] | undefined {
  const { cases: sent } = values as Record<string, unknown>;
  if (sent === undefined || sent === "") return [];
  if (typeof sent !== "string") return undefined;
  try {
    return z.array(caseInput).safeParse(JSON.parse(sent)).data;
  } catch {
    return undefined;
  }
}

/**
 * What's wrong with a list of `cases` in `unit`, each said to `issue` under
 * its field, one Case's as `caseField` names it: 1 to 50, each with a name
 * of its own, whatever its capitals, and its amount.
 */
export function casesIssues(
  cases: readonly CaseSent[] | undefined,
  unit: Unit | undefined,
  issue: (field: string, message: string) => void,
) {
  if (!cases || cases.length < 1 || cases.length > mostCases) {
    issue("cases", messages.cases);
    return;
  }
  cases.forEach((one, index) => {
    const wrong = (field: string, message: string) =>
      issue(caseField(index, field), message);
    if (one.name === "") {
      wrong("name", messages.caseName);
    } else if (one.name.length > mostCaseNameCharacters) {
      wrong("name", messages.shorterCaseName);
    } else if (
      cases.slice(0, index).some(({ name }) => isSameCase(name, one.name))
    ) {
      wrong("name", messages.caseNameTaken);
    }
    occasionAmountIssues(one, unit, wrong);
  });
}
