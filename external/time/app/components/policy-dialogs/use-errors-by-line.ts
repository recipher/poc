import { useMemo, useState } from "react";

import { refusedAs } from "../../lib/dialog-form";

type Refused = Parameters<typeof refusedAs>[0];

/**
 * What a form calls the fields of one of its lines: each as it's sent, by the
 * line's `index`, and as it's drawn, by its `key`, which it keeps wherever it
 * moves to.
 */
export type LineFields = (
  index: number,
  key: number,
) => readonly (readonly [sent: string, drawn: string])[];

const byLine = (
  errors: Partial<Record<string, string>>,
  keys: readonly number[],
  fieldsOf: LineFields,
) => {
  const drawn = new Map(keys.flatMap((key, index) => fieldsOf(index, key)));
  return Object.fromEntries(
    Object.entries(errors).map(([field, message]) => [
      drawn.get(field) ?? field,
      message,
    ]),
  ) as Record<string, string>;
};

/**
 * The errors of a form sent as a list of lines, each by the line it's about,
 * wherever that has moved to. `keys` are the lines' as they're drawn, and
 * `invalid` is what the action refused. Call `onSent` as the form is sent, as
 * the action's errors are in the order the lines were in then. Give `server` to
 * `useInlineChecks`, and what its `check` finds to `byDrawnLine`. Define `fieldsOf`
 * outside the component.
 */
export function useErrorsByLine(
  keys: readonly number[],
  invalid: Refused | undefined,
  fieldsOf: LineFields,
) {
  const [sent, setSent] = useState<readonly number[]>([]);
  const server = useMemo(
    () =>
      invalid &&
      refusedAs({
        ...invalid,
        errors: byLine(invalid.errors, sent, fieldsOf),
      }),
    [invalid, sent, fieldsOf],
  );
  return {
    server,
    byDrawnLine: (errors: Partial<Record<string, string>>) =>
      byLine(errors, keys, fieldsOf),
    onSent: () => setSent(keys),
  };
}
