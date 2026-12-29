import { newId } from "@poc/db";

import { perYearOf, type TypeSettings } from "../lib/policies.ts";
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
  return protectsItself(read.settings, typeId)
    ? { ok: false, failure: "malformed" }
    : read;
}
