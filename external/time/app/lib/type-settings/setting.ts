/**
 * What each of a Type's settings in a Policy says of itself, in one file
 * each: how a form sends it, how its rows store it, and how a Policy's
 * Change holds it, each written and read back. Pure and client-safe, as the
 * Changes view reads a Change in the browser.
 *
 * A setting deals in its own part of the settings, its slice, so the whole
 * (`index.ts`) is its settings' slices side by side.
 */
import type { Unit } from "../unit-facts.ts";

export type Fields = Readonly<Record<string, string | undefined>>;

/** Says what's wrong with one of the `Field`s a form sends. */
export type Issue<Field extends string> = (
  field: Field,
  message: string,
) => void;

export interface FormContext {
  unit: Unit | undefined;
  allowance?: number | undefined;
  newId: () => string;
}

/** `Field` is what its form sends that can be wrong, nothing unless given. */
export interface Setting<Slice, Row, Field extends string = never> {
  form: {
    write: (slice: Slice, unit: Unit) => Record<string, string>;
    read: (sent: Fields, context: FormContext, issue: Issue<Field>) => Slice;
  };
  rows: {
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

/** The fields of each of `Settings` that can be wrong. */
export type FieldOfSetting<Settings> = Settings extends {
  form: {
    read: (sent: never, context: never, issue: Issue<infer Field>) => unknown;
  };
}
  ? Field
  : never;
