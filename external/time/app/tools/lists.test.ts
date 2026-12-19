// @vitest-environment node
import { expect, it } from "vitest";

import { nameBytes, shortName } from "./lists.ts";

const bytes = (name: string) =>
  new TextEncoder().encode(JSON.stringify(name)).length - 2;

it("leaves a name that fits as it is", () => {
  expect(shortName("Annual leave")).toBe("Annual leave");
  expect(shortName("n".repeat(nameBytes))).toBe("n".repeat(nameBytes));
});

it("cuts a longer name to what fits, ending with an ellipsis", () => {
  const cut = shortName("n".repeat(nameBytes + 1));
  expect(cut).toBe(`${"n".repeat(nameBytes - 3)}…`);
  expect(bytes(cut)).toBe(nameBytes);
});

it("counts a name as the bytes it takes in a result, not its characters", () => {
  // Three bytes each, then four each (a pair of UTF-16 units), then six
  // each: JSON writes a control character as `\u0001`.
  for (const character of ["字", "😀", "\u0001", '"']) {
    const cut = shortName(character.repeat(400));
    expect(bytes(cut)).toBeLessThanOrEqual(nameBytes);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.length).toBeGreaterThan(20);
  }
});

it("never cuts a character in half", () => {
  const cut = shortName("😀".repeat(400));
  expect(cut.slice(0, -1)).toBe("😀".repeat((cut.length - 1) / 2));
});
