/**
 * A Type's Waiting period (ADR 0097): none over the layer above, a length,
 * or left to the layer above where nothing's said.
 */
import {
  mostWaitingPeriod,
  type PerLeaveYear,
  policyMessages as messages,
  waitingPeriodLengthMessage,
  type WaitingPeriodUnit,
  waitingPeriodUnits,
  type WaitingPeriodVariant,
  waitingPeriodVariants,
} from "../policies.ts";
import { wholeIn } from "./amounts.ts";
import { chosen, typedNumber } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

export type WaitingPeriodSlice = Pick<PerLeaveYear, "waitingPeriod">;

export interface WaitingPeriodRow {
  waitingPeriodLength: number | null;
  waitingPeriodUnit: WaitingPeriodUnit | null;
  waitingPeriodVariant: WaitingPeriodVariant | null;
}

const none: WaitingPeriodRow = {
  waitingPeriodLength: null,
  waitingPeriodUnit: null,
  waitingPeriodVariant: null,
};

export const waitingPeriodSetting: Setting<
  WaitingPeriodSlice,
  WaitingPeriodRow
> = {
  form: {
    owns: oneOf([
      "waitingPeriod",
      "waitingPeriodLength",
      "waitingPeriodVariant",
    ]),
    write: ({ waitingPeriod }): Record<string, string> =>
      !waitingPeriod
        ? {}
        : waitingPeriod === "none"
          ? { waitingPeriod }
          : {
              waitingPeriod: waitingPeriod.unit,
              waitingPeriodLength: String(waitingPeriod.length),
              waitingPeriodVariant: waitingPeriod.variant,
            },
    read(sent, _context, issue) {
      const unit = chosen(
        sent,
        "waitingPeriod",
        ["none", ...waitingPeriodUnits],
        messages.waitingPeriod,
        issue,
      );
      const variant = chosen(
        sent,
        "waitingPeriodVariant",
        waitingPeriodVariants,
        messages.waitingPeriodVariant,
        issue,
      );
      if (unit === undefined) return {};
      if (unit === "none") return { waitingPeriod: "none" };
      const length = typedNumber(sent, "waitingPeriodLength");
      if (!wholeIn(length, 1, mostWaitingPeriod[unit])) {
        issue("waitingPeriodLength", waitingPeriodLengthMessage(unit));
      }
      if (variant === undefined) {
        issue("waitingPeriodVariant", messages.waitingPeriodVariant);
        return {};
      }
      return {
        waitingPeriod: { length: length ?? Number.NaN, unit, variant },
      };
    },
  },
  rows: {
    none,
    /** None over the layer above as a length of 0. */
    write: ({ waitingPeriod }) =>
      !waitingPeriod
        ? none
        : waitingPeriod === "none"
          ? { ...none, waitingPeriodLength: 0 }
          : {
              waitingPeriodLength: waitingPeriod.length,
              waitingPeriodUnit: waitingPeriod.unit,
              waitingPeriodVariant: waitingPeriod.variant,
            },
    read: ({
      waitingPeriodLength: length,
      waitingPeriodUnit: unit,
      waitingPeriodVariant: variant,
    }) =>
      length === 0
        ? { waitingPeriod: "none" }
        : length === null || unit === null || variant === null
          ? {}
          : { waitingPeriod: { length, unit, variant } },
  },
  change: {
    write: ({ waitingPeriod }) => (waitingPeriod ? { waitingPeriod } : {}),
    read({ waitingPeriod: value }) {
      if (value === "none") return { waitingPeriod: "none" };
      if (typeof value !== "object" || value === null) return {};
      const { length, unit, variant } = value as Record<string, unknown>;
      const knownUnit = waitingPeriodUnits.find((known) => known === unit);
      const knownVariant = waitingPeriodVariants.find(
        (known) => known === variant,
      );
      return typeof length === "number" && knownUnit && knownVariant
        ? { waitingPeriod: { length, unit: knownUnit, variant: knownVariant } }
        : {};
    },
  },
};
