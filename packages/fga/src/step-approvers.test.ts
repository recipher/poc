import { expect, it } from "vitest";

import { mayPassAs } from "./step-approvers.ts";
import type { UserLister } from "./users.ts";

const holders: Record<string, string[]> = {
  can_approve_as_workforce_manager: ["Wes@Example.com", "olga@example.com"],
  can_approve_as_hr_manager: ["olga@example.com", " hope@example.com"],
};
const users: UserLister = {
  usersOf: async (object, relation) =>
    object === "worker:w1" ? (holders[relation] ?? []) : [],
};

it("gives each who may pass a step as any of its kinds once, less those who can't, whatever their emails' case", async () => {
  expect(
    await mayPassAs(users, "w1", ["workforce_manager", "hr_manager"], []),
  ).toEqual(["wes@example.com", "olga@example.com", "hope@example.com"]);
  expect(
    await mayPassAs(users, "w1", ["workforce_manager"], ["OLGA@example.com "]),
  ).toEqual(["wes@example.com"]);
  expect(await mayPassAs(users, "w1", ["hr_team"], [])).toEqual([]);
});
