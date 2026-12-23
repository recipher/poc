// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { ToolListing } from "@poc/tools";
import { exampleProblems } from "@poc/tools/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { trackToolsAs } from "../test/tools.ts";
import examples from "./examples.json";
import { trackTools } from "./index.ts";

// What Track commits for the Assistant's live checks, which hand both
// files to the real models (the platform's `@poc/assistant` README, "Live
// checks").

const db = await testDb<DB>();

it("commits the tool list its listing endpoint gives (run Vitest with -u after changing a Tool)", async () => {
  const listed = await trackToolsAs(db).list();
  if (listed.status !== 200) throw new Error(`Answered ${listed.status}.`);
  const listing: ToolListing = { tools: listed.tools };
  await expect(`${JSON.stringify(listing, null, 2)}\n`).toMatchFileSnapshot(
    "./tools.json",
  );
});

it("commits example results for every Tool, each one its declared output and under 16 KB", () => {
  expect(exampleProblems(trackTools, examples)).toEqual([]);
});
