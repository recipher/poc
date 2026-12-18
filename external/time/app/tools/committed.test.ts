// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { ToolListing } from "@poc/tools";
import { exampleProblems } from "@poc/tools/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import { timeToolsAs } from "../test/tools.ts";
import examples from "./examples.json";
import { timeTools } from "./index.ts";

// What Time commits for the Assistant's live checks, which hand both files
// to the real models (the platform's `packages/assistant/README.md`, "Live
// checks").

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

it("commits the tool list its listing endpoint gives (run Vitest with -u after changing a Tool)", async () => {
  const listed = await timeToolsAs(createTimeData(db), {
    policies: createPoliciesData(db, alice, memoryPublisher()),
    timeOff: createTimeOffData(db, alice, memoryPublisher()),
  }).list();
  if (listed.status !== 200) throw new Error(`Answered ${listed.status}.`);
  const listing: ToolListing = { tools: listed.tools };
  await expect(`${JSON.stringify(listing, null, 2)}\n`).toMatchFileSnapshot(
    "./tools.json",
  );
});

it("commits example results for every Tool, each one its declared output and under 16 KB", () => {
  expect(exampleProblems(timeTools, examples)).toEqual([]);
});
