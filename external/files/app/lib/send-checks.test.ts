import { describe, expect, it } from "vitest";

import { contentsErrors, tooManyFiles } from "./send-checks";
import type { ChosenFile } from "./use-send";

let chosen = 0;
const file = (rest: Partial<ChosenFile> = {}): ChosenFile => ({
  id: ++chosen,
  sent: 0,
  file: new File(["made up"], "hours.csv"),
  ...rest,
});
const ready = () => file({ kind: "payroll_input" });
const bad = () => file({ problem: "It’s empty" });

describe("what a Transfer holds", () => {
  it.each<[string, ChosenFile[], string | undefined]>([
    ["no files", [], "Choose at least one file"],
    ["a file with no kind", [ready(), file()], "Choose what each file is"],
    ["one that can't be sent", [bad()], "Remove each file that can’t be sent"],
    [
      "one of each",
      [bad(), file()],
      "Remove each file that can’t be sent, and choose what the others are",
    ],
    ["files ready to send", [ready(), ready()], undefined],
  ])("is checked as it's sent: %s", (_, files, error) => {
    expect(contentsErrors("November", files).files).toBe(error);
  });

  it("is up to 20 files", () => {
    const files = Array.from({ length: 22 }, ready);
    expect(tooManyFiles(files.slice(0, 20))).toBeUndefined();
    expect(contentsErrors("November", files).files).toBe(
      "A Transfer holds up to 20 files. Remove 2.",
    );
  });

  it("has a title, and not of spaces", () => {
    expect(contentsErrors("November", [ready()])).toEqual({});
    expect(contentsErrors(" ", [ready()])).toEqual({ title: "Enter a title" });
  });
});
