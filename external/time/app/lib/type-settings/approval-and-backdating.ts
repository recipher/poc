/** Whether a Type needs approval in advance, and how far it may be backdated. */
import {
  type Backdating,
  type BackdatingKind,
  mostBackdatingDays,
  policyMessages as messages,
  type TypeSettings,
} from "../policies.ts";
import { wholeIn } from "./amounts.ts";
import { chosen, ticked, typedNumber } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

const kinds = ["none", "days", "unlimited"] as const;

export type ApprovalAndBackdating = Pick<
  TypeSettings,
  "approval" | "backdating"
>;

/** Its `policy_types` columns: all `null` where the Type is withdrawn. */
export interface ApprovalAndBackdatingRow {
  approval: boolean | null;
  backdating: BackdatingKind | null;
  backdatingDays: number | null;
}

/**
 * What a Type counted per Arrival always has, whatever's sent: it needs
 * approval, and its Window limits it, not how far back it's entered.
 */
export const perArrivalApprovalAndBackdating: ApprovalAndBackdating = {
  approval: true,
  backdating: "unlimited",
};

/** `backdating` as its columns, and a Change, hold it: its kind, and its days. */
const heldBackdating = (backdating: Backdating) =>
  typeof backdating === "number"
    ? { backdating: "days" as const, backdatingDays: backdating }
    : { backdating, backdatingDays: null };

export const approvalAndBackdating: Setting<
  ApprovalAndBackdating,
  ApprovalAndBackdatingRow
> = {
  form: {
    owns: oneOf(["approval", "backdating", "backdatingDays"]),
    write: ({ approval, backdating }) => ({
      ...(approval && { approval: "on" }),
      ...(typeof backdating === "number"
        ? { backdating: "days", backdatingDays: String(backdating) }
        : { backdating }),
    }),
    read(sent, _context, issue) {
      const kind = chosen(
        sent,
        "backdating",
        kinds,
        messages.backdating,
        issue,
      );
      const days = typedNumber(sent, "backdatingDays");
      if (kind === undefined) issue("backdating", messages.backdating);
      if (kind === "days" && !wholeIn(days, 1, mostBackdatingDays)) {
        issue("backdatingDays", messages.backdatingDays);
      }
      return {
        approval: ticked(sent, "approval"),
        backdating: kind === "days" ? days! : kind!,
      };
    },
  },
  rows: {
    none: { approval: null, backdating: null, backdatingDays: null },
    write: ({ approval, backdating }) => ({
      approval,
      ...heldBackdating(backdating),
    }),
    read: ({ approval, backdating, backdatingDays }) => ({
      approval: approval!,
      backdating: backdating === "days" ? backdatingDays! : backdating!,
    }),
  },
  change: {
    write: ({ approval, backdating }) => ({
      approval,
      ...heldBackdating(backdating),
    }),
    read: ({ approval, backdating, backdatingDays }) => ({
      approval: approval === true,
      backdating:
        backdating === "days"
          ? Number(backdatingDays)
          : (backdating as "none" | "unlimited"),
    }),
  },
};
