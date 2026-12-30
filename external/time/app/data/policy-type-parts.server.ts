import { newId } from "@poc/db";

import {
  carriesAllToTake,
  isTakenNextYear,
  perYearOf,
  policyMessages,
  type TypeSettings,
} from "../lib/policies.ts";
import { readSettings } from "../lib/type-settings/index.ts";
import {
  type Part,
  type Standing,
  withPart,
} from "../lib/type-settings/parts.ts";
import type { Fields } from "../lib/type-settings/setting.ts";
import type { PartRefused } from "./policies-data.ts";

export function protectsItself(settings: TypeSettings, typeId: string) {
  const perYear = perYearOf(settings);
  return (
    perYear !== undefined &&
    (perYear.carryOver.protectedBy.some(
      (protector) => protector.typeId === typeId,
    ) ||
      (perYear.pausedBy ?? []).includes(typeId))
  );
}

/** Whether `settings`, over those `above`, have a Carry-over too small for when its leave is taken (ADR 0125). */
function losesLeave(settings: TypeSettings, above: TypeSettings | undefined) {
  const own = perYearOf(settings);
  const over = above && perYearOf(above);
  return (
    own !== undefined &&
    isTakenNextYear({
      accrual: own.accrual ?? over?.accrual ?? null,
      canBeTaken: own.canBeTaken ?? over?.canBeTaken ?? null,
    }) &&
    !carriesAllToTake(own.carryOver)
  );
}

export function settingsWithPart(
  typeId: string,
  part: Part,
  sent: Fields,
  standing: Standing,
): { ok: true; settings: TypeSettings } | PartRefused {
  const fields = withPart(part, sent, standing);
  if (fields === "changed") return { ok: false, failure: "changed" };
  const read = readSettings(fields, newId);
  if (!read.ok) return { ok: false, failure: "invalid", errors: read.errors };
  if (protectsItself(read.settings, typeId)) {
    return { ok: false, failure: "malformed" };
  }
  // Said by its field, where its own dialog sets both; the write checks the
  // settings in force together, whichever part is sent.
  return part === "settings" && losesLeave(read.settings, standing.above)
    ? {
        ok: false,
        failure: "invalid",
        errors: { canBeTaken: policyMessages.carryOverTooSmall },
      }
    : read;
}
