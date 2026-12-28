// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { expect, it } from "vitest";

import {
  down,
  up,
} from "./migrations/2026122821_1350_create_reports_and_misdeliveries.ts";
import { seedTransfers } from "./seed-transfers.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const misdeliveries = () =>
  owner
    .selectFrom("transfers")
    .select(["id", "misdeliveryAt", "misdeliveryBy", "misdeliveryReason"])
    .where("misdeliveryAt", "is not", null)
    .orderBy("id")
    .execute();

it("makes a Misdelivery of each already recalled for a mistake, if it was ever Available", async () => {
  await seedTransfers(owner);
  const [needless, unseen, ...mistakes] = await misdeliveries();
  expect(mistakes.length).toBeGreaterThan(0);
  await down(owner);
  await owner
    .updateTable("transfers")
    .set({ recallReason: "no_longer_needed" })
    .where("id", "=", needless!.id)
    .execute();
  await owner
    .updateTable("transfers")
    .set({ availableAt: null })
    .where("id", "=", unseen!.id)
    .execute();

  await up(owner);

  // By whom and when its Change says.
  expect(await misdeliveries()).toEqual(mistakes);
});
