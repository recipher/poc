import { useEffect, useState } from "react";
import { useFetcher } from "react-router";

import { amountValues } from "./amount-values";
import { settled } from "./dialog-form";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  type WorkerLeaveYears,
} from "./leave-year";
import type { LeaveYearUnit } from "./policies";
import type { PolicyFormResult } from "./policy-forms";
import { heldInMinutes } from "./unit-facts";
import { yearlyAmountTyped } from "./yearly-additions";

/** Enough for a child born this Leave year to grow up, and for most of a career. */
const yearsOffered = 40;

export function yearsFrom(years: WorkerLeaveYears, first: LeaveYearBounds) {
  const offered = [first];
  while (offered.length < yearsOffered) {
    offered.push(leaveYearAfter(years, offered.at(-1)!).bounds);
  }
  return offered;
}

/**
 * What the form's `fields` would bring the Entitlement to, by the action's
 * `intent`, which writes nothing: only the server knows all that cuts it with
 * the Allowance. Nothing is asked without `fields`.
 */
export function useYearlyPreview(
  intent: string,
  fields: Record<string, string> | undefined,
) {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = fields && JSON.stringify(fields);
  useEffect(() => {
    if (asked === undefined) return;
    const waiting = setTimeout(
      () =>
        void submit(
          {
            ...(JSON.parse(asked) as Record<string, string>),
            intent,
            asked,
          },
          { method: "post" },
        ),
      settled,
    );
    return () => clearTimeout(waiting);
  }, [asked, intent, submit]);
  // Only what was asked last, not what's still to be asked.
  const found = data && "ok" in data ? data.yearly : undefined;
  return state === "idle" && found?.asked === asked ? found : undefined;
}

/** What's typed of one, its fields ready to be asked about once it can be. */
export function useYearlyFields(
  unit: LeaveYearUnit,
  initial: {
    /** None for one still to be typed. */
    amount?: number;
    firstYear: string;
    lastYear: string;
    reason: string;
  },
) {
  const { amount: held = "", amountMinutes = "" } =
    initial.amount === undefined
      ? {}
      : amountValues("amount", initial.amount, unit);
  const inHours = heldInMinutes(unit);
  const [typed, setTyped] = useState({
    days: inHours ? "" : held,
    hours: inHours ? held : "",
    minutes: amountMinutes,
    firstYear: initial.firstYear,
    lastYear: initial.lastYear,
    reason: initial.reason,
  });
  const { days, hours, minutes, firstYear, lastYear } = typed;
  return {
    typed,
    set: (field: keyof typeof typed) => (value: string) =>
      setTyped((now) => ({ ...now, [field]: value })),
    asked:
      yearlyAmountTyped(unit, typed) === undefined || typed.lastYear === ""
        ? undefined
        : // Not its reason, which changes no figure.
          { days, hours, minutes, firstYear, lastYear },
  };
}

export const figuresClass =
  "flex flex-col gap-1 rounded-md border px-3 py-1.5 text-sm";

/** What a Yearly addition joins where it can be taken only from the next Leave year (ADR 0125). */
export const earnedForNext = "earned for the next Leave year";
