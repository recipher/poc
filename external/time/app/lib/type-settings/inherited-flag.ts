/**
 * What a setting that is yes, no or left to the layer above is, whichever it
 * is: a form says beside it whether it shows one, a row holds null where it's
 * left, and a Change leaves it out. Reading it from a form isn't here, as the
 * rules for that differ.
 */
import type { PerLeaveYear } from "../policies.ts";
import { ticked } from "./sent.ts";
import type { Fields, Setting } from "./setting.ts";

type Flag = "proRate" | "wholeFirstYear" | "scalesUp";

type Slice<Key extends Flag> = Pick<PerLeaveYear, Key>;

/** The column of the setting `Key`, null where it's left to the layer above. */
export type InheritedFlagRow<Key extends Flag> = Record<Key, boolean | null>;

/** The parts of the setting `key` that are the same for each such setting. */
export function inheritedFlag<Key extends Flag>(key: Key) {
  const shownField = `${key}Shown`;
  const said = (from: Readonly<Partial<Record<Key, unknown>>>) =>
    (typeof from[key] === "boolean" ? { [key]: from[key] } : {}) as Slice<Key>;
  return {
    /** Whether the form `sent` shows it, rather than leaving it. */
    shown: (sent: Fields) => ticked(sent, shownField),
    /** What a form sends for it. */
    write: (slice: Slice<Key>): Record<string, string> => ({
      ...(slice[key] != null && { [shownField]: "on" }),
      ...(slice[key] && { [key]: "on" }),
    }),
    rows: {
      none: { [key]: null } as InheritedFlagRow<Key>,
      write: (slice) =>
        ({ [key]: slice[key] ?? null }) as InheritedFlagRow<Key>,
      read: said,
    } satisfies Setting<Slice<Key>, InheritedFlagRow<Key>>["rows"],
    change: {
      write: said,
      read: (change) => said(change as Slice<Key>),
    } satisfies Setting<Slice<Key>, InheritedFlagRow<Key>>["change"],
  };
}
