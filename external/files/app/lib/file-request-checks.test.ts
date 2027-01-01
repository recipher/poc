import { describe, expect, it } from "vitest";

import { besideIn, wantedErrors, wantedOf } from "./file-request-checks";
import { wantedSchema } from "./file-requests";

const filled = { kinds: "payroll_input,other", title: "Hours", due: "" };

/** The fields the server would refuse, by the names the form gives them. */
function serverRefuses(values: Record<string, string>) {
  const parsed = wantedSchema.safeParse(wantedOf(values));
  const paths = parsed.error?.issues.map(({ path }) => String(path[0])) ?? [];
  return paths.map((path) => (path === "dueOn" ? "due" : path)).sort();
}

describe("what a File request asks for", () => {
  // Nothing else can be typed: the title's input and the date picker stop it.
  it.each<[string, Record<string, string>, string[]]>([
    ["everything filled in", filled, []],
    ["a due date", { ...filled, due: "2026-02-28" }, []],
    ["no File kind", { title: "Hours", due: "" }, ["kinds"]],
    ["no title", { ...filled, title: "" }, ["title"]],
    ["a title of spaces", { ...filled, title: "  " }, ["title"]],
    ["neither", { title: "", due: "" }, ["kinds", "title"]],
  ])("is refused in the form as on the server: %s", (_, values, refused) => {
    expect(Object.keys(wantedErrors(values)).sort()).toEqual(refused);
    expect(serverRefuses(values)).toEqual(refused);
  });

  it("is posted as the server takes it, leaving out a kind there isn't", () => {
    expect(wantedOf({ ...filled, kinds: "other,secret,payslip" })).toEqual({
      title: "Hours",
      kinds: ["payslip", "other"],
      dueOn: null,
    });
  });
});

it("puts a refusal beside its field, if the form has it", () => {
  const beside = besideIn(["kinds", "title", "due"]);
  expect(beside("duePast")).toBe("due");
  expect(beside("notConnected")).toBeUndefined();
  expect(beside("closed")).toBeUndefined();
});
