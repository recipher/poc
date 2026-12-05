import { describe, expect, it } from "vitest";

import { parseScript } from "./scripts.ts";

describe("parseScript", () => {
  it.each([
    [["up"]],
    [["down"]],
    [["down", "-v"]],
    [["migrate"]],
    [["migrate:down"]],
    [["seed"]],
    [["reset"]],
    [["types"]],
    [["types", "--verify"]],
  ])("accepts %j", (argv) => {
    const [command, ...args] = argv;
    expect(parseScript(argv)).toEqual({ command, args });
  });

  // `sst dev` runs a DevCommand's `command` without a shell, so
  // `npm run db:up && npm run db:migrate` reached `up` as stray arguments
  // and only `up` ran.
  it.each([
    [["up", "&&", "npm", "run", "db:migrate"]],
    [["migrate", "extra"]],
    [["seed", "extra"]],
    [["down", "-v", "extra"]],
    [["types", "--verify", "extra"]],
  ])("rejects unexpected arguments in %j", (argv) => {
    expect(() => parseScript(argv)).toThrow(/Unexpected arguments/);
  });

  it.each([[[]], [["migrat"]], [["toString"]]])(
    "rejects the unknown command %j",
    (argv) => {
      expect(() => parseScript(argv)).toThrow(/Usage/);
    },
  );
});
