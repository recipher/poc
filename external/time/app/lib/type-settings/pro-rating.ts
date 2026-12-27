/**
 * Whether a Type counted per Leave year is pro-rated by a Worker's Working
 * patterns, or leaves it to the layer above, where a form doesn't show it.
 */
import type { PerLeaveYear } from "../policies.ts";
import { ticked } from "./sent.ts";
import { oneOf, type Setting } from "./setting.ts";

export type ProRatingSlice = Pick<PerLeaveYear, "proRate">;

export interface ProRatingRow {
  proRate: boolean | null;
}

const said = (proRate: boolean | null | undefined) =>
  proRate == null ? {} : { proRate };

export const proRatingSetting: Setting<ProRatingSlice, ProRatingRow> = {
  form: {
    owns: oneOf(["proRate", "proRateShown"]),
    write: ({ proRate }) => ({
      ...(proRate != null && { proRateShown: "on" }),
      ...(proRate && { proRate: "on" }),
    }),
    read: (sent) =>
      ticked(sent, "proRateShown") ? { proRate: ticked(sent, "proRate") } : {},
  },
  rows: {
    none: { proRate: null },
    write: ({ proRate = null }) => ({ proRate }),
    read: ({ proRate }) => said(proRate),
  },
  change: {
    write: ({ proRate }) => said(proRate),
    /** Only where it isn't, as pro-rating goes unsaid. */
    read: ({ proRate }) => (proRate === false ? { proRate } : {}),
  },
};
