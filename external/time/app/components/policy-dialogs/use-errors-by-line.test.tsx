import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { type LineFields, useErrorsByLine } from "./use-errors-by-line";

const fieldsOf: LineFields = (index, key) => [
  [`lines.${index}.name`, `line-${key}-name`],
  [`lines.${index}.amount`, `line-${key}-amount`],
];

interface Drawn {
  keys: readonly number[];
  invalid?: {
    intent: string;
    errors: Record<string, string>;
    values: Record<string, string>;
  };
}

/** The errors of lines sent in the order `sent`, then refused with `errors`. */
function refused(sent: readonly number[], errors: Record<string, string>) {
  const drawn = renderHook(
    ({ keys, invalid }: Drawn) => useErrorsByLine(keys, invalid, fieldsOf),
    { initialProps: { keys: sent } as Drawn },
  );
  act(() => drawn.result.current.onSent());
  const invalid = { intent: "set-type", errors, values: {} };
  drawn.rerender({ keys: sent, invalid });
  return {
    server: () => drawn.result.current.server,
    byDrawnLine: (found: Record<string, string>) =>
      drawn.result.current.byDrawnLine(found),
    draw: (keys: readonly number[]) => drawn.rerender({ keys, invalid }),
  };
}

describe("a form's errors by line", () => {
  it("are each by the line the action refused, in every field of it", () => {
    const { server } = refused([4, 7], {
      "lines.0.name": "Name it",
      "lines.1.amount": "Too much",
    });

    expect(server()?.errors).toEqual({
      "line-4-name": "Name it",
      "line-7-amount": "Too much",
    });
  });

  it("stay with their line once one before it is removed", () => {
    const { server, byDrawnLine, draw } = refused([0, 1, 2], {
      "lines.2.name": "Name it",
    });
    draw([1, 2]);

    expect(server()?.errors).toEqual({ "line-2-name": "Name it" });
    expect(byDrawnLine({ "lines.1.name": "Name it" })).toEqual({
      "line-2-name": "Name it",
    });
  });

  it("stay with their line once the lines change order, or one is added", () => {
    const { server, byDrawnLine, draw } = refused([0, 1], {
      "lines.0.amount": "Too much",
    });
    draw([1, 0, 2]);

    expect(server()?.errors).toEqual({ "line-0-amount": "Too much" });
    expect(byDrawnLine({ "lines.1.amount": "Too much" })).toEqual({
      "line-0-amount": "Too much",
    });
  });

  it("tell the second line from the eleventh, and leave what's about no line", () => {
    const keys = Array.from({ length: 11 }, (_, at) => at + 20);
    const { server } = refused(keys, {
      "lines.10.name": "Name it",
      form: "Reload",
    });

    expect(server()?.errors).toEqual({
      "line-30-name": "Name it",
      form: "Reload",
    });
  });
});
