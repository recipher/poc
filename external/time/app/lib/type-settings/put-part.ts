import {
  losesLeaveToTake,
  perYearOf,
  policyMessages,
  type TypeSettings,
} from "../policies.ts";
import { takingIn } from "../taken-effect.ts";
import { readSettings } from "./index.ts";
import { type Part, type Standing, withPart } from "./parts.ts";
import type { Fields } from "./setting.ts";

/**
 * Why a part of a Type's settings can't be put into those that stand:
 * `changed` where it no longer fits them, `malformed` where no dialog sends
 * it, and `invalid` with what's wrong with each field.
 */
export type PartRefused =
  | { ok: false; failure: "changed" | "malformed" }
  | { ok: false; failure: "invalid"; errors: Partial<Record<string, string>> };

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
  return (
    own !== undefined &&
    losesLeaveToTake({
      ...takingIn(settings, above),
      carryOver: own.carryOver,
    })
  );
}

/**
 * All of a Type's settings with what a dialog `sent` for `part` put into
 * those that stand, or why not. The server saves by it, and the browser
 * checks the dialog by it, so the two agree. Client-safe.
 */
export function putPart(
  typeId: string,
  part: Part,
  sent: Fields,
  standing: Standing,
  newId: () => string,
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
