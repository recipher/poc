/**
 * What each of a Type's settings in a Policy says of itself, in one file
 * each: how a form sends it, how its rows store it, and how a Policy's
 * Change holds it, each written and read back. Pure and client-safe, as the
 * Changes view reads a Change in the browser.
 *
 * A setting deals in its own part of the settings, its slice, so the whole
 * (`index.ts`) is its settings' slices side by side.
 */
import type { Unit } from "../policies.ts";

/** A form's fields as sent: one ticked is there, one not ticked isn't. */
export type Fields = Readonly<Record<string, string | undefined>>;

/** Says what's wrong with `field`. The first said of a field is the one shown. */
export type Issue = (field: string, message: string) => void;

/** What reading a form's fields for one setting depends on beyond them. */
export interface FormContext {
  /** What the Type's amounts are typed in, nothing where the form says none. */
  unit: Unit | undefined;
  /** The Type's own Allowance per Leave year as sent, which its Steps pass. */
  allowance?: number | undefined;
  /** An id for what's new, such as a Requirement. */
  newId: () => string;
}

/**
 * One setting, dealing in `Slice`, the part of a Type's settings that's
 * its own; stored as `Row`, its `policy_types` columns with any rows it has
 * in a table of its own. Amounts are in `unit`: the Type's, or the one the
 * layers above come to where it's left to them.
 */
export interface Setting<Slice, Row> {
  form: {
    /** Whether `field` is one of this setting's. */
    owns: (field: string) => boolean;
    write: (slice: Slice, unit: Unit) => Record<string, string>;
    /** What `sent` comes to. Worth using only where nothing's said to `issue`. */
    read: (sent: Fields, context: FormContext, issue: Issue) => Slice;
  };
  rows: {
    /** What a Type without the setting stores. */
    none: Row;
    write: (slice: Slice, unit: Unit) => Row;
    read: (row: Row, unit: Unit) => Slice;
  };
  change: {
    /** Leaves out what it has none of where Changes always have. */
    write: (slice: Slice, unit: Unit) => Record<string, unknown>;
    /** Reads any Change ever written, one from before the setting too. */
    read: (change: Readonly<Record<string, unknown>>) => Slice;
  };
}

/** Whether a field is one of `names`, for a setting's `owns`. */
export const oneOf = (names: readonly string[]) => {
  const known = new Set(names);
  return (field: string) => known.has(field);
};
