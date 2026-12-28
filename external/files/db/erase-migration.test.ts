// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { expect, it } from "vitest";

import { down, up } from "./migrations/2026122820_1354_erase.ts";
import { seedTransfers } from "./seed-transfers.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

it("clears the message of one already Refused, and of no other", async () => {
  await seedTransfers(owner);
  // As it was, seeded Erased ones and all.
  await down(owner);
  await owner
    .updateTable("transfers")
    .set({ message: "For Oliver" })
    .where("status", "in", ["refused", "available"])
    .execute();

  await up(owner);

  const messages = await owner
    .selectFrom("transfers")
    .select(["status", "message"])
    .distinct()
    .where("status", "in", ["refused", "available"])
    .orderBy("status")
    .execute();
  expect(messages).toEqual([
    { status: "available", message: "For Oliver" },
    { status: "refused", message: null },
  ]);
});
