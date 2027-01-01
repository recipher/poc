import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { isDate } from "@poc/ui/lib/date";

import {
  mostPayGroupNameCharacters,
  payGroupMessages,
} from "./pay-group-checks";

export const offCycleFields = ["name", "payDate", "milestoneSetId"] as const;
export type OffCycleField = (typeof offCycleFields)[number];

/**
 * What's wrong with an Off-cycle's name and Pay date, for its form and its action
 * alike. Only the action knows which names are taken and dates are out of range.
 */
export function offCycleErrors({
  name = "",
  payDate = "",
}: Record<string, string>): FieldErrors<OffCycleField> {
  const trimmed = name.trim();
  return {
    ...(!trimmed
      ? { name: payGroupMessages.name }
      : trimmed.length > mostPayGroupNameCharacters && {
          name: payGroupMessages.shorterName,
        }),
    ...(!isDate(payDate) && { payDate: "Choose a Pay date" }),
  };
}
